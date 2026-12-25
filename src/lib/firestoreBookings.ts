import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ENABLE_TOP_LEVEL_HOST_FIELD } from './envConfig';
import {
  BRAND_CONFIG,
  encodeStoredPackageId,
  getRequiredHours,
  parseStoredBookingMeta,
  type BookingRecordType,
  type BookingRequest,
  type BookingStatus,
  type DayAvailability,
  type PublicSettings,
  type SessionHost,
  type SlotOccupancyState,
  type StaffMember,
} from '../shared/catalog';

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function docToBooking(data: Record<string, unknown>, id: string): BookingRequest {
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
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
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

export async function fetchMonthAvailabilityFirestore(
  monthStr: string
): Promise<Record<string, DayAvailability>> {
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return {};

  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const startDate = `${year}-${String(monthIdx + 1).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(daysInMonth).padStart(
    2,
    '0'
  )}`;

  const days: Record<string, DayAvailability> = {};
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const slots: DayAvailability = {};
    for (const hr of BRAND_CONFIG.operatingHours) {
      slots[String(hr)] = 'available';
    }
    days[key] = slots;
  }

  const path = 'availability_slots';
  try {
    const q = query(
      collection(db, path),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      limit(400)
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      // Availability privacy: only project date, hour, and coarse occupancy state into client memory.
      // Never propagate bookingRef or timestamps to public UI components.
      const data = docSnap.data();
      const dateKey = typeof data.date === 'string' ? data.date : '';
      const hour = typeof data.hour === 'number' ? data.hour : -1;
      const rawState = data.state;
      const state: SlotOccupancyState | undefined =
        rawState === 'pending' || rawState === 'confirmed' || rawState === 'blocked'
          ? rawState
          : undefined;
      if (dateKey && days[dateKey] && state && BRAND_CONFIG.operatingHours.includes(hour)) {
        days[dateKey][String(hour)] = state;
      }
    });
    return days;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicSettingsFirestore(): Promise<PublicSettings> {
  const envDefault =
    (import.meta.env.VITE_WHATSAPP_BUSINESS_NUMBER as string | undefined)?.replace(/\D/g, '') || '';
  const fallback: PublicSettings = {
    whatsappNumber: envDefault,
    businessLabel: BRAND_CONFIG.brand,
  };

  try {
    const snap = await getDoc(doc(db, 'settings', 'public'));
    if (!snap.exists()) return fallback;
    const data = snap.data();
    return {
      whatsappNumber:
        typeof data.whatsappNumber === 'string' && data.whatsappNumber.trim()
          ? data.whatsappNumber.replace(/\D/g, '')
          : envDefault,
      businessLabel:
        typeof data.businessLabel === 'string' && data.businessLabel.trim()
          ? data.businessLabel
          : BRAND_CONFIG.brand,
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch {
    // Public fallback if settings doc hasn't been initialized yet
    return fallback;
  }
}

export async function savePublicSettingsFirestore(
  whatsappNumber: string,
  businessLabel: string
): Promise<void> {
  const cleanedPhone = whatsappNumber.replace(/\D/g, '').slice(0, 20);
  const cleanedLabel = businessLabel.trim().slice(0, 80) || BRAND_CONFIG.brand;
  const path = 'settings/public';
  try {
    await setDoc(doc(db, 'settings', 'public'), {
      whatsappNumber: cleanedPhone,
      businessLabel: cleanedLabel,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CreateFirestoreBookingInput {
  ref: string;
  recordType: BookingRecordType;
  host: SessionHost;
  name: string;
  phone: string;
  slotDate: string;
  slotStartHour: number | null;
  hours: number;
  packageId: string | null;
  storedPackageId?: string;
  packageName: string;
  services: string[];
  extras: string[];
  outcall: boolean;
  totalAed: number;
  note: string;
}

export async function createBookingInFirestore(
  input: CreateFirestoreBookingInput
): Promise<BookingRequest> {
  const isEnquiry = input.recordType === 'enquiry';
  const isFlexible = isEnquiry || input.slotDate === 'Flexible' || input.slotStartHour === null;
  const bookingPath = `bookings/${input.ref}`;
  const storedPkg =
    input.storedPackageId ??
    encodeStoredPackageId({
      packageId: input.packageId,
      host: input.host,
      recordType: input.recordType,
    });

  const batch = writeBatch(db);
  const bookingDocRef = doc(db, 'bookings', input.ref);

  const payload: Record<string, unknown> = {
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
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Top-level host & recordType are written only once staged Firestore rules allowing those keys are deployed.
  if (ENABLE_TOP_LEVEL_HOST_FIELD) {
    payload.host = input.host;
    payload.recordType = input.recordType;
  }

  batch.set(bookingDocRef, payload);

  if (!isEnquiry && !isFlexible && input.slotStartHour !== null) {
    const hoursToHold = getRequiredHours(input.slotStartHour, input.hours);
    for (const hr of hoursToHold) {
      const slotId = `${input.slotDate}_${hr}`;
      batch.set(doc(db, 'availability_slots', slotId), {
        date: input.slotDate,
        hour: hr,
        state: 'pending',
        bookingRef: input.ref,
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    // Distinguish atomic slot conflict from other Firestore failures
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') && !isFlexible) {
      throw new Error(
        'One or more hours in your selected window were just reserved. Please pick another open time slot.'
      );
    }
    handleFirestoreError(error, OperationType.CREATE, bookingPath);
  }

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

export async function checkIsAuthorizedStaff(user: User | null): Promise<{
  authorized: boolean;
  isAdmin: boolean;
}> {
  if (!user || !user.emailVerified) {
    return { authorized: false, isAdmin: false };
  }
  if (user.email?.toLowerCase() === BRAND_CONFIG.bootstrapAdminEmail.toLowerCase()) {
    return { authorized: true, isAdmin: true };
  }
  try {
    const snap = await getDoc(doc(db, 'staff', user.uid));
    if (snap.exists()) {
      const data = snap.data();
      return { authorized: true, isAdmin: data.role === 'admin' };
    }
    return { authorized: false, isAdmin: false };
  } catch {
    return { authorized: false, isAdmin: false };
  }
}

export function subscribeStaffBookings(
  onBookings: (bookings: BookingRequest[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: BookingRequest[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docToBooking(docSnap.data() as Record<string, unknown>, docSnap.id));
      });
      onBookings(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e.message : 'Unable to load bookings.');
      }
    }
  );
}

export async function updateStaffBookingFirestore(
  booking: BookingRequest,
  patch: Partial<{ status: BookingStatus; depositPaid: boolean; staffNotes: string }>
): Promise<void> {
  const path = `bookings/${booking.ref}`;
  const batch = writeBatch(db);
  const bookingRef = doc(db, 'bookings', booking.ref);

  const updateFields: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status !== undefined) updateFields.status = patch.status;
  if (patch.depositPaid !== undefined) updateFields.depositPaid = patch.depositPaid;
  if (patch.staffNotes !== undefined) updateFields.staffNotes = patch.staffNotes.slice(0, 1200);

  batch.update(bookingRef, updateFields);

  // Synchronize calendar slot locks safely when status transitions (skip enquiries & Flexible slots)
  if (
    patch.status !== undefined &&
    booking.recordType !== 'enquiry' &&
    booking.slotDate !== 'Flexible' &&
    booking.slotStartHour !== null
  ) {
    const occupiedHours = getRequiredHours(booking.slotStartHour, booking.hours);
    const slotSnaps = await Promise.all(
      occupiedHours.map((hr) => getDoc(doc(db, 'availability_slots', `${booking.slotDate}_${hr}`)))
    );

    if (patch.status === 'cancelled') {
      // Only release slots still owned by this booking (never wipe a different booking or staff block)
      occupiedHours.forEach((hr, idx) => {
        const snap = slotSnaps[idx];
        const ownerRef = snap.exists() ? String(snap.data().bookingRef ?? '') : '';
        if (snap.exists() && ownerRef === booking.ref) {
          batch.delete(doc(db, 'availability_slots', `${booking.slotDate}_${hr}`));
        }
      });
    } else {
      // Verify no other booking or staff block has claimed any hour in this window before locking
      for (let idx = 0; idx < occupiedHours.length; idx++) {
        const hr = occupiedHours[idx];
        const snap = slotSnaps[idx];
        if (snap.exists()) {
          const ownerRef = String(snap.data().bookingRef ?? '');
          if (ownerRef !== booking.ref) {
            throw new Error(
              `Cannot activate ${booking.ref}: ${String(hr).padStart(
                2,
                '0'
              )}:00 on ${booking.slotDate} is already occupied (${ownerRef || 'staff block'}).`
            );
          }
        }
      }
      const nextState: SlotOccupancyState =
        patch.status === 'confirmed' || patch.status === 'completed' ? 'confirmed' : 'pending';
      for (const hr of occupiedHours) {
        const slotRef = doc(db, 'availability_slots', `${booking.slotDate}_${hr}`);
        batch.set(slotRef, {
          date: booking.slotDate,
          hour: hr,
          state: nextState,
          bookingRef: booking.ref,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStaffBookingFirestore(booking: BookingRequest): Promise<void> {
  const path = `bookings/${booking.ref}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'bookings', booking.ref));

  if (
    booking.recordType !== 'enquiry' &&
    booking.slotDate !== 'Flexible' &&
    booking.slotStartHour !== null
  ) {
    const occupiedHours = getRequiredHours(booking.slotStartHour, booking.hours);
    const slotSnaps = await Promise.all(
      occupiedHours.map((hr) => getDoc(doc(db, 'availability_slots', `${booking.slotDate}_${hr}`)))
    );
    occupiedHours.forEach((hr, idx) => {
      const snap = slotSnaps[idx];
      const ownerRef = snap.exists() ? String(snap.data().bookingRef ?? '') : '';
      if (snap.exists() && ownerRef === booking.ref) {
        batch.delete(doc(db, 'availability_slots', `${booking.slotDate}_${hr}`));
      }
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleStaffBlockFirestore(
  dateKey: string,
  hour: number | 'ALL',
  daySlots: DayAvailability | undefined
): Promise<void> {
  const path = `availability_slots/${dateKey}`;
  const batch = writeBatch(db);

  if (hour === 'ALL') {
    const allBlocked = BRAND_CONFIG.operatingHours.every(
      (hr) => daySlots?.[String(hr)] === 'blocked'
    );
    for (const hr of BRAND_CONFIG.operatingHours) {
      const state = daySlots?.[String(hr)] ?? 'available';
      if (state === 'pending' || state === 'confirmed') continue;
      const slotRef = doc(db, 'availability_slots', `${dateKey}_${hr}`);
      if (allBlocked) {
        batch.delete(slotRef);
      } else {
        batch.set(slotRef, {
          date: dateKey,
          hour: hr,
          state: 'blocked',
          bookingRef: '',
          updatedAt: serverTimestamp(),
        });
      }
    }
  } else {
    const current = daySlots?.[String(hour)] ?? 'available';
    if (current === 'pending' || current === 'confirmed') return;
    const slotRef = doc(db, 'availability_slots', `${dateKey}_${hour}`);
    if (current === 'blocked') {
      batch.delete(slotRef);
    } else {
      batch.set(slotRef, {
        date: dateKey,
        hour,
        state: 'blocked',
        bookingRef: '',
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listStaffMembersFirestore(): Promise<StaffMember[]> {
  const path = 'staff';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    const list: StaffMember[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      list.push({
        uid: typeof d.uid === 'string' ? d.uid : docSnap.id,
        email: typeof d.email === 'string' ? d.email : '',
        role: d.role === 'admin' ? 'admin' : 'staff',
        createdAt: timestampToIso(d.createdAt),
      });
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addStaffMemberFirestore(
  uid: string,
  email: string,
  role: 'admin' | 'staff'
): Promise<void> {
  const cleanUid = uid.trim();
  const path = `staff/${cleanUid}`;
  try {
    await setDoc(doc(db, 'staff', cleanUid), {
      uid: cleanUid,
      email: email.trim().toLowerCase(),
      role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeStaffMemberFirestore(uid: string): Promise<void> {
  const path = `staff/${uid}`;
  try {
    await deleteDoc(doc(db, 'staff', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
