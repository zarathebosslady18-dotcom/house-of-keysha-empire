import fs from 'node:fs';
import { cert, getApps, initializeApp, applicationDefault, type App } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  encodeStoredPackageId,
  getRequiredHours,
  parseStoredBookingMeta,
  type BookingRecordType,
  type BookingRequest,
  type BookingStatus,
  type SessionHost,
  type SlotOccupancyState,
} from '../shared/catalog.ts';
import type { ServerFirebaseConfig } from './firebaseConfig.ts';

export class SlotConflictError extends Error {
  readonly code = 'SLOT_CONFLICT';
  constructor(message: string) {
    super(message);
    this.name = 'SlotConflictError';
  }
}

export class BookingNotFoundError extends Error {
  readonly code = 'BOOKING_NOT_FOUND';
  constructor(message: string) {
    super(message);
    this.name = 'BookingNotFoundError';
  }
}

export interface CreateBookingTransactionInput {
  ref: string;
  recordType: BookingRecordType;
  host: SessionHost;
  name: string;
  phone: string;
  note: string;
  slotDate: string;
  slotStartHour: number | null;
  hours: number;
  packageId: string | null;
  storedPackageId: string;
  packageName: string;
  services: string[];
  extras: string[];
  outcall: boolean;
  totalAed: number;
}

export interface UpdateBookingTransactionPatch {
  status?: BookingStatus;
  depositPaid?: boolean;
  staffNotes?: string;
}

export interface BookingTransactionStore {
  readonly kind: 'firebase-admin' | 'test-transactional';
  createBookingAtomic(input: CreateBookingTransactionInput): Promise<BookingRequest>;
  updateBookingStatusAtomic(
    ref: string,
    patch: UpdateBookingTransactionPatch
  ): Promise<BookingRequest>;
  deleteBookingAtomic(ref: string): Promise<void>;
}

/**
 * Short-lived in-process slot reservation guard used during `/api/bookings/validate`
 * on Starter Tier staging where direct client `writeBatch` follows validation.
 * Prevents two simultaneous validation requests for the exact same slot window from
 * both receiving 200 OK in the same tick before Firestore locks commit.
 */
export class SlotReservationGuard {
  private readonly holds = new Map<string, number>();
  private readonly ttlMs: number;

  constructor(ttlMs = 15_000) {
    this.ttlMs = ttlMs;
  }

  private prune(now: number): void {
    for (const [key, expiresAt] of this.holds.entries()) {
      if (expiresAt <= now) {
        this.holds.delete(key);
      }
    }
  }

  tryAcquire(slotDate: string, hours: number[], now = Date.now()): { ok: boolean; conflictHour?: number } {
    this.prune(now);
    const keys = hours.map((hr) => `${slotDate}_${hr}`);
    for (let i = 0; i < keys.length; i++) {
      const expiresAt = this.holds.get(keys[i]);
      if (expiresAt && expiresAt > now) {
        return { ok: false, conflictHour: hours[i] };
      }
    }
    const expiresAt = now + this.ttlMs;
    for (const k of keys) {
      this.holds.set(k, expiresAt);
    }
    return { ok: true };
  }

  release(slotDate: string, hours: number[]): void {
    for (const hr of hours) {
      this.holds.delete(`${slotDate}_${hr}`);
    }
  }
}

function adminTimestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function adminDocToBooking(data: Record<string, unknown>, id: string): BookingRequest {
  const rawHour = typeof data.slotStartHour === 'number' ? data.slotStartHour : -1;
  const services = Array.isArray(data.services)
    ? data.services.filter((s): s is string => typeof s === 'string')
    : [];
  const extras = Array.isArray(data.extras)
    ? data.extras.filter((e): e is string => typeof e === 'string')
    : [];
  const rawPackageId = typeof data.packageId === 'string' && data.packageId ? data.packageId : null;
  const packageName = typeof data.packageName === 'string' ? data.packageName : 'Custom Session';

  const meta = parseStoredBookingMeta({
    rawHost: data.host,
    rawRecordType: data.recordType,
    packageId: rawPackageId,
    packageName,
    services,
    extras,
  });

  return {
    ref: typeof data.ref === 'string' ? data.ref : id,
    createdAt: adminTimestampToIso(data.createdAt),
    updatedAt: adminTimestampToIso(data.updatedAt),
    status: (data.status as BookingStatus) ?? 'new',
    recordType: meta.recordType,
    host: meta.host,
    depositPaid: Boolean(data.depositPaid),
    name: typeof data.name === 'string' ? data.name : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    slotDate: typeof data.slotDate === 'string' ? data.slotDate : 'Flexible',
    slotStartHour: rawHour >= 12 && rawHour <= 23 ? rawHour : null,
    hours: typeof data.hours === 'number' ? data.hours : 1,
    packageId: meta.packageId,
    packageName,
    services,
    extras,
    outcall: Boolean(data.outcall),
    totalAed: typeof data.totalAed === 'number' ? data.totalAed : 0,
    note: typeof data.note === 'string' ? data.note : '',
    staffNotes: typeof data.staffNotes === 'string' ? data.staffNotes : '',
  };
}

class FirebaseAdminBookingStore implements BookingTransactionStore {
  readonly kind = 'firebase-admin' as const;
  private readonly db: Firestore;
  private readonly stagedRulesActive: boolean;

  constructor(db: Firestore, stagedRulesActive: boolean) {
    this.db = db;
    this.stagedRulesActive = stagedRulesActive;
  }

  async createBookingAtomic(input: CreateBookingTransactionInput): Promise<BookingRequest> {
    const isEnquiry = input.recordType === 'enquiry';
    const isFlexible = isEnquiry || input.slotDate === 'Flexible' || input.slotStartHour === null;
    const requiredHours =
      !isFlexible && input.slotStartHour !== null
        ? getRequiredHours(input.slotStartHour, input.hours)
        : [];
    const storedPkg =
      input.storedPackageId ||
      encodeStoredPackageId({
        packageId: input.packageId,
        host: input.host,
        recordType: input.recordType,
      });

    await this.db.runTransaction(async (tx) => {
      const bookingRef = this.db.collection('bookings').doc(input.ref);
      const existingBooking = await tx.get(bookingRef);
      if (existingBooking.exists) {
        throw new SlotConflictError(`Booking reference ${input.ref} already exists. Please retry.`);
      }

      // 1. Authoritative availability check inside the ACID Firestore transaction
      if (requiredHours.length > 0) {
        const slotRefs = requiredHours.map((hr) =>
          this.db.collection('availability_slots').doc(`${input.slotDate}_${hr}`)
        );
        const slotSnaps = await Promise.all(slotRefs.map((ref) => tx.get(ref)));
        for (let i = 0; i < slotSnaps.length; i++) {
          if (slotSnaps[i].exists) {
            const hr = requiredHours[i];
            throw new SlotConflictError(
              `Time slot ${String(hr).padStart(2, '0')}:00 on ${input.slotDate} is already reserved. Please choose another open window.`
            );
          }
        }
      }

      // 2. Write authoritative booking/enquiry document
      const bookingDoc: Record<string, unknown> = {
        ref: input.ref,
        status: 'new',
        depositPaid: false,
        name: input.name.slice(0, 80),
        phone: input.phone.slice(0, 40),
        slotDate: isFlexible ? 'Flexible' : input.slotDate.slice(0, 16),
        slotStartHour: isFlexible ? -1 : input.slotStartHour,
        hours: isEnquiry ? 1 : input.hours,
        packageId: storedPkg.slice(0, 40),
        packageName: input.packageName.slice(0, 80),
        services: input.services.slice(0, 20),
        extras: input.extras.slice(0, 15),
        outcall: isEnquiry ? false : Boolean(input.outcall),
        totalAed: isEnquiry ? 0 : Math.round(input.totalAed),
        note: input.note.slice(0, 600),
        staffNotes: '',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (this.stagedRulesActive) {
        bookingDoc.host = input.host;
        bookingDoc.recordType = input.recordType;
      }

      tx.set(bookingRef, bookingDoc);

      // 3. Atomically reserve every required hour slot
      for (const hr of requiredHours) {
        const slotId = `${input.slotDate}_${hr}`;
        const publicSlotRef = this.db.collection('availability_slots').doc(slotId);
        const privateLockRef = this.db.collection('booking_slot_locks').doc(slotId);

        if (this.stagedRulesActive) {
          // Privacy-hardened staged schema: public calendar doc omits bookingRef
          tx.set(publicSlotRef, {
            date: input.slotDate,
            hour: hr,
            state: 'pending',
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.set(publicSlotRef, {
            date: input.slotDate,
            hour: hr,
            state: 'pending',
            bookingRef: input.ref,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        // Private server-only ownership record so cancellation always releases ONLY owned slots
        tx.set(privateLockRef, {
          bookingRef: input.ref,
          date: input.slotDate,
          hour: hr,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });

    const nowIso = new Date().toISOString();
    return {
      ref: input.ref,
      createdAt: nowIso,
      updatedAt: nowIso,
      status: 'new',
      recordType: input.recordType,
      host: input.host,
      depositPaid: false,
      name: input.name,
      phone: input.phone,
      slotDate: isFlexible ? 'Flexible' : input.slotDate,
      slotStartHour: isFlexible ? null : input.slotStartHour,
      hours: isEnquiry ? 1 : input.hours,
      packageId: isEnquiry ? null : input.packageId,
      packageName: input.packageName,
      services: input.services,
      extras: input.extras,
      outcall: isEnquiry ? false : input.outcall,
      totalAed: isEnquiry ? 0 : Math.round(input.totalAed),
      note: input.note,
      staffNotes: '',
    };
  }

  async updateBookingStatusAtomic(
    ref: string,
    patch: UpdateBookingTransactionPatch
  ): Promise<BookingRequest> {
    let updatedBooking: BookingRequest | null = null;

    await this.db.runTransaction(async (tx) => {
      const bookingDocRef = this.db.collection('bookings').doc(ref);
      const snap = await tx.get(bookingDocRef);
      if (!snap.exists) {
        throw new BookingNotFoundError(`Booking ${ref} not found.`);
      }

      const current = adminDocToBooking(snap.data() as Record<string, unknown>, snap.id);
      const nextStatus = patch.status ?? current.status;
      const nextDepositPaid = patch.depositPaid ?? current.depositPaid;
      const nextStaffNotes =
        patch.staffNotes !== undefined ? patch.staffNotes.slice(0, 1200) : current.staffNotes;

      if (
        patch.status !== undefined &&
        current.recordType !== 'enquiry' &&
        current.slotDate !== 'Flexible' &&
        current.slotStartHour !== null
      ) {
        const occupiedHours = getRequiredHours(current.slotStartHour, current.hours);
        const publicRefs = occupiedHours.map((hr) =>
          this.db.collection('availability_slots').doc(`${current.slotDate}_${hr}`)
        );
        const privateLockRefs = occupiedHours.map((hr) =>
          this.db.collection('booking_slot_locks').doc(`${current.slotDate}_${hr}`)
        );
        const [publicSnaps, lockSnaps] = await Promise.all([
          Promise.all(publicRefs.map((r) => tx.get(r))),
          Promise.all(privateLockRefs.map((r) => tx.get(r))),
        ]);

        if (patch.status === 'cancelled') {
          occupiedHours.forEach((_hr, idx) => {
            const pubSnap = publicSnaps[idx];
            const lockSnap = lockSnaps[idx];
            const ownerRef = lockSnap.exists
              ? String(lockSnap.data()?.bookingRef ?? '')
              : pubSnap.exists
                ? String(pubSnap.data()?.bookingRef ?? '')
                : '';
            if (ownerRef === current.ref) {
              if (pubSnap.exists) tx.delete(publicRefs[idx]);
              if (lockSnap.exists) tx.delete(privateLockRefs[idx]);
            }
          });
        } else {
          // Verify no other booking or staff block owns any hour before locking/updating
          for (let i = 0; i < occupiedHours.length; i++) {
            const pubSnap = publicSnaps[i];
            const lockSnap = lockSnaps[i];
            if (pubSnap.exists) {
              const ownerRef = lockSnap.exists
                ? String(lockSnap.data()?.bookingRef ?? '')
                : String(pubSnap.data()?.bookingRef ?? '');
              if (ownerRef !== current.ref) {
                throw new SlotConflictError(
                  `Cannot activate ${current.ref}: ${String(occupiedHours[i]).padStart(
                    2,
                    '0'
                  )}:00 on ${current.slotDate} is already occupied (${ownerRef || 'staff block'}).`
                );
              }
            }
          }

          const nextState: SlotOccupancyState =
            patch.status === 'confirmed' || patch.status === 'completed' ? 'confirmed' : 'pending';

          occupiedHours.forEach((hr, idx) => {
            if (this.stagedRulesActive) {
              tx.set(publicRefs[idx], {
                date: current.slotDate,
                hour: hr,
                state: nextState,
                updatedAt: FieldValue.serverTimestamp(),
              });
            } else {
              tx.set(publicRefs[idx], {
                date: current.slotDate,
                hour: hr,
                state: nextState,
                bookingRef: current.ref,
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
            tx.set(privateLockRefs[idx], {
              bookingRef: current.ref,
              date: current.slotDate,
              hour: hr,
              updatedAt: FieldValue.serverTimestamp(),
            });
          });
        }
      }

      const updateFields: Record<string, unknown> = {
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (patch.status !== undefined) updateFields.status = patch.status;
      if (patch.depositPaid !== undefined) updateFields.depositPaid = patch.depositPaid;
      if (patch.staffNotes !== undefined) updateFields.staffNotes = nextStaffNotes;

      tx.update(bookingDocRef, updateFields);

      updatedBooking = {
        ...current,
        status: nextStatus,
        depositPaid: nextDepositPaid,
        staffNotes: nextStaffNotes,
        updatedAt: new Date().toISOString(),
      };
    });

    return updatedBooking!;
  }

  async deleteBookingAtomic(ref: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const bookingDocRef = this.db.collection('bookings').doc(ref);
      const snap = await tx.get(bookingDocRef);
      if (!snap.exists) {
        throw new BookingNotFoundError(`Booking ${ref} not found.`);
      }

      const current = adminDocToBooking(snap.data() as Record<string, unknown>, snap.id);

      if (
        current.recordType !== 'enquiry' &&
        current.slotDate !== 'Flexible' &&
        current.slotStartHour !== null
      ) {
        const occupiedHours = getRequiredHours(current.slotStartHour, current.hours);
        const publicRefs = occupiedHours.map((hr) =>
          this.db.collection('availability_slots').doc(`${current.slotDate}_${hr}`)
        );
        const privateLockRefs = occupiedHours.map((hr) =>
          this.db.collection('booking_slot_locks').doc(`${current.slotDate}_${hr}`)
        );
        const [publicSnaps, lockSnaps] = await Promise.all([
          Promise.all(publicRefs.map((r) => tx.get(r))),
          Promise.all(privateLockRefs.map((r) => tx.get(r))),
        ]);

        occupiedHours.forEach((_hr, idx) => {
          const pubSnap = publicSnaps[idx];
          const lockSnap = lockSnaps[idx];
          const ownerRef = lockSnap.exists
            ? String(lockSnap.data()?.bookingRef ?? '')
            : pubSnap.exists
              ? String(pubSnap.data()?.bookingRef ?? '')
              : '';
          if (ownerRef === current.ref) {
            if (pubSnap.exists) tx.delete(publicRefs[idx]);
            if (lockSnap.exists) tx.delete(privateLockRefs[idx]);
          }
        });
      }

      tx.delete(bookingDocRef);
    });
  }
}

/**
 * Creates a real Firebase Admin Firestore transactional store ONLY when explicit
 * service account / ADC IAM credentials are configured (Blaze / IAM-enabled GCP project).
 * Returns null on AI Studio Starter Tier previews where runtime IAM datastore access is denied.
 */
export function createFirebaseAdminBookingStore(
  firebaseConfig: ServerFirebaseConfig,
  env: NodeJS.ProcessEnv = process.env
): BookingTransactionStore | null {
  if (!firebaseConfig.projectId) return null;

  const rawServiceAccount = (env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const credentialsPath = (env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  const useAdc = (env.FIREBASE_ADMIN_USE_ADC || '').trim().toLowerCase() === 'true';

  if (!rawServiceAccount && !credentialsPath && !useAdc) {
    return null;
  }

  try {
    const appName = `hok-admin-${firebaseConfig.projectId}`;
    let adminApp: App | undefined = getApps().find((a) => a.name === appName);

    if (!adminApp) {
      if (rawServiceAccount) {
        const parsed = JSON.parse(rawServiceAccount) as Record<string, string>;
        adminApp = initializeApp(
          {
            credential: cert(parsed),
            projectId: firebaseConfig.projectId,
          },
          appName
        );
      } else if (credentialsPath && fs.existsSync(credentialsPath)) {
        const parsed = JSON.parse(fs.readFileSync(credentialsPath, 'utf8')) as Record<string, string>;
        adminApp = initializeApp(
          {
            credential: cert(parsed),
            projectId: firebaseConfig.projectId,
          },
          appName
        );
      } else if (useAdc) {
        adminApp = initializeApp(
          {
            credential: applicationDefault(),
            projectId: firebaseConfig.projectId,
          },
          appName
        );
      }
    }

    if (!adminApp) return null;

    const db =
      firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
        ? getFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
        : getFirestore(adminApp);

    const stagedRulesActive =
      (env.FIRESTORE_STAGED_RULES_ACTIVE || env.VITE_FIRESTORE_HOST_FIELD_DEPLOYED || '')
        .trim()
        .toLowerCase() === 'true';

    return new FirebaseAdminBookingStore(db, stagedRulesActive);
  } catch (err) {
    console.error(
      'Failed to initialize Firebase Admin booking store:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}
