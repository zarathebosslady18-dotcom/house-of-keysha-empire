import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  createApp,
  type CreateAppOptions,
  type GeminiClientLike,
  type VerifiedFirebaseUser,
} from '../src/server/app.ts';
import {
  BookingNotFoundError,
  SlotConflictError,
  type BookingTransactionStore,
  type CreateBookingTransactionInput,
  type UpdateBookingTransactionPatch,
} from '../src/server/bookingStore.ts';
import {
  getRequiredHours,
  type BookingRequest,
  type DayAvailability,
  type SlotOccupancyState,
} from '../src/shared/catalog.ts';

/**
 * Serialized ACID transactional store used strictly inside automated tests to
 * mirror Firestore `db.runTransaction(...)` isolation semantics—including
 * intentional async microtask yields between reads and writes to expose races.
 */
class TestTransactionalBookingStore implements BookingTransactionStore {
  readonly kind = 'test-transactional' as const;
  readonly bookings = new Map<string, BookingRequest>();
  readonly publicSlots = new Map<
    string,
    { date: string; hour: number; state: SlotOccupancyState }
  >();
  readonly privateLocks = new Map<
    string,
    { bookingRef: string; date: string; hour: number }
  >();

  private txQueue: Promise<unknown> = Promise.resolve();

  private runTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.txQueue.then(fn, fn);
    this.txQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async createBookingAtomic(input: CreateBookingTransactionInput): Promise<BookingRequest> {
    return this.runTransaction(async () => {
      if (this.bookings.has(input.ref)) {
        throw new SlotConflictError(`Duplicate ref ${input.ref}`);
      }

      const isEnquiry = input.recordType === 'enquiry';
      const isFlexible = isEnquiry || input.slotDate === 'Flexible' || input.slotStartHour === null;
      const requiredHours =
        !isFlexible && input.slotStartHour !== null
          ? getRequiredHours(input.slotStartHour, input.hours)
          : [];

      // Simulate async Firestore transaction read latency
      await new Promise((resolve) => setTimeout(resolve, 4));

      for (const hr of requiredHours) {
        const slotId = `${input.slotDate}_${hr}`;
        if (this.publicSlots.has(slotId) || this.privateLocks.has(slotId)) {
          throw new SlotConflictError(
            `Time slot ${String(hr).padStart(2, '0')}:00 on ${input.slotDate} is already reserved.`
          );
        }
      }

      const nowIso = new Date().toISOString();
      const record: BookingRequest = {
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

      this.bookings.set(record.ref, record);
      for (const hr of requiredHours) {
        const slotId = `${input.slotDate}_${hr}`;
        // Privacy-hardened staged public slot omits bookingRef
        this.publicSlots.set(slotId, {
          date: input.slotDate,
          hour: hr,
          state: 'pending',
        });
        this.privateLocks.set(slotId, {
          bookingRef: record.ref,
          date: input.slotDate,
          hour: hr,
        });
      }

      return record;
    });
  }

  async updateBookingStatusAtomic(
    ref: string,
    patch: UpdateBookingTransactionPatch
  ): Promise<BookingRequest> {
    return this.runTransaction(async () => {
      const current = this.bookings.get(ref);
      if (!current) {
        throw new BookingNotFoundError(`Booking ${ref} not found.`);
      }

      await new Promise((resolve) => setTimeout(resolve, 2));

      if (
        patch.status !== undefined &&
        current.recordType !== 'enquiry' &&
        current.slotDate !== 'Flexible' &&
        current.slotStartHour !== null
      ) {
        const occupiedHours = getRequiredHours(current.slotStartHour, current.hours);

        if (patch.status === 'cancelled') {
          for (const hr of occupiedHours) {
            const slotId = `${current.slotDate}_${hr}`;
            const lock = this.privateLocks.get(slotId);
            if (lock && lock.bookingRef === current.ref) {
              this.publicSlots.delete(slotId);
              this.privateLocks.delete(slotId);
            }
          }
        } else {
          for (const hr of occupiedHours) {
            const slotId = `${current.slotDate}_${hr}`;
            if (this.publicSlots.has(slotId)) {
              const lock = this.privateLocks.get(slotId);
              if (!lock || lock.bookingRef !== current.ref) {
                throw new SlotConflictError(
                  `Cannot activate ${current.ref}: ${String(hr).padStart(2, '0')}:00 is owned by another reservation.`
                );
              }
            }
          }

          const nextState: SlotOccupancyState =
            patch.status === 'confirmed' || patch.status === 'completed' ? 'confirmed' : 'pending';
          for (const hr of occupiedHours) {
            const slotId = `${current.slotDate}_${hr}`;
            this.publicSlots.set(slotId, {
              date: current.slotDate,
              hour: hr,
              state: nextState,
            });
            this.privateLocks.set(slotId, {
              bookingRef: current.ref,
              date: current.slotDate,
              hour: hr,
            });
          }
        }
      }

      const updated: BookingRequest = {
        ...current,
        status: patch.status ?? current.status,
        depositPaid: patch.depositPaid ?? current.depositPaid,
        staffNotes: patch.staffNotes !== undefined ? patch.staffNotes : current.staffNotes,
        updatedAt: new Date().toISOString(),
      };
      this.bookings.set(ref, updated);
      return updated;
    });
  }

  async deleteBookingAtomic(ref: string): Promise<void> {
    return this.runTransaction(async () => {
      const current = this.bookings.get(ref);
      if (!current) {
        throw new BookingNotFoundError(`Booking ${ref} not found.`);
      }

      await new Promise((resolve) => setTimeout(resolve, 2));

      if (
        current.recordType !== 'enquiry' &&
        current.slotDate !== 'Flexible' &&
        current.slotStartHour !== null
      ) {
        const occupiedHours = getRequiredHours(current.slotStartHour, current.hours);
        for (const hr of occupiedHours) {
          const slotId = `${current.slotDate}_${hr}`;
          const lock = this.privateLocks.get(slotId);
          if (lock && lock.bookingRef === current.ref) {
            this.publicSlots.delete(slotId);
            this.privateLocks.delete(slotId);
          }
        }
      }

      this.bookings.delete(ref);
    });
  }
}

async function withServer(
  options: CreateAppOptions,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = createApp({
    appEnv: 'staging',
    firebaseConfig: {
      apiKey: 'synthetic-staging-key',
      projectId: 'synthetic-staging-project',
      firestoreDatabaseId: '(default)',
      bootstrapAdminEmail: 'admin@synthetic.test',
      source: 'env',
    },
    now: () => new Date('2026-06-10T10:00:00.000Z'), // 14:00 Dubai GST
    retryDelayMs: 0,
    rateLimits: {
      validateMax: 100,
      staffReplyMax: 100,
      windowMs: 60_000,
    },
    ...options,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

const SYNTHETIC_BOOKING = {
  recordType: 'booking',
  host: 'keysha',
  name: 'Synthetic Guest',
  phone: '+971 50 100 2000',
  note: 'Synthetic concurrency verification booking',
  slotDate: '2026-06-20',
  slotStartHour: 15,
  hours: 1,
  explicitPackageId: 'curated',
  selectedServiceIds: ['collar'],
  selectedExtraIds: [],
  outcall: false,
  expectedTotalAed: 1500,
  consentAccepted: true,
};

const AUTH_FIXTURES = {
  verifyIdToken: async (token: string): Promise<VerifiedFirebaseUser | null> => {
    if (token === 'unverified-token') {
      return { uid: 'u-unverified', email: 'unverified@synthetic.test', emailVerified: false };
    }
    if (token === 'non-staff-token') {
      return { uid: 'u-guest', email: 'guest@synthetic.test', emailVerified: true };
    }
    if (token === 'staff-token') {
      return { uid: 'u-staff', email: 'concierge@synthetic.test', emailVerified: true };
    }
    if (token === 'admin-token') {
      return { uid: 'u-admin', email: 'admin@synthetic.test', emailVerified: true };
    }
    return null;
  },
  verifyAuthorizedStaff: async (_token: string, user: VerifiedFirebaseUser): Promise<boolean> => {
    return user.uid === 'u-staff' || user.uid === 'u-admin';
  },
};

const MOCK_GEMINI: GeminiClientLike = {
  chat: async () => 'Synthetic concierge reply.',
  generateReply: async () => 'Synthetic staff WhatsApp draft. — House of Keysha',
};

describe('Priority 1 — Authoritative Transactional Booking & Concurrency Integrity', () => {
  it('allows strictly 1 winner out of 10 simultaneous booking requests for the exact same slot', async () => {
    const store = new TestTransactionalBookingStore();

    await withServer({ bookingStore: store, geminiClient: null }, async (baseUrl) => {
      const healthRes = await fetch(`${baseUrl}/health`);
      const health = (await healthRes.json()) as {
        capabilities: { serverAuthoritativeBookingWrites: boolean };
      };
      assert.equal(health.capabilities.serverAuthoritativeBookingWrites, true);

      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          fetch(`${baseUrl}/api/bookings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...SYNTHETIC_BOOKING,
              name: `Synthetic Racer ${idx + 1}`,
            }),
          })
        )
      );

      const statuses = responses.map((r) => r.status);
      const createdCount = statuses.filter((s) => s === 201).length;
      const conflictCount = statuses.filter((s) => s === 409).length;

      assert.equal(createdCount, 1, `Expected strictly 1 created booking, got ${createdCount}`);
      assert.equal(conflictCount, 9, `Expected strictly 9 conflicts, got ${conflictCount}`);
      assert.equal(store.bookings.size, 1);
      assert.equal(store.publicSlots.size, 1);
      assert.equal(store.privateLocks.size, 1);

      const [winner] = Array.from(store.bookings.values());
      const lock = store.privateLocks.get('2026-06-20_15');
      assert.equal(lock?.bookingRef, winner.ref);
    });
  });

  it('prevents overlapping multi-hour concurrent reservations (15:00x2h vs 16:00x1h)', async () => {
    const store = new TestTransactionalBookingStore();

    await withServer({ bookingStore: store, geminiClient: null }, async (baseUrl) => {
      const reqA = fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...SYNTHETIC_BOOKING,
          name: 'Synthetic Guest A',
          slotStartHour: 15,
          hours: 2,
          expectedTotalAed: 3000,
        }),
      });

      const reqB = fetch(`${baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...SYNTHETIC_BOOKING,
          name: 'Synthetic Guest B',
          slotStartHour: 16,
          hours: 1,
          expectedTotalAed: 1500,
        }),
      });

      const [resA, resB] = await Promise.all([reqA, reqB]);
      const pair = [resA.status, resB.status].sort((a, b) => a - b);
      assert.deepEqual(pair, [201, 409]);
      assert.equal(store.bookings.size, 1);

      // Ensure no partial/orphan slot lock exists
      const [winner] = Array.from(store.bookings.values());
      const expectedSlotCount = winner.hours;
      assert.equal(store.publicSlots.size, expectedSlotCount);
      assert.equal(store.privateLocks.size, expectedSlotCount);
    });
  });

  it('blocks tampered pricing, invalid packages, past dates, elapsed GST hours, and missing consent', async () => {
    const store = new TestTransactionalBookingStore();

    await withServer({ bookingStore: store, geminiClient: null }, async (baseUrl) => {
      const cases = [
        { ...SYNTHETIC_BOOKING, expectedTotalAed: 50 },
        { ...SYNTHETIC_BOOKING, explicitPackageId: 'injected_free_pkg' },
        { ...SYNTHETIC_BOOKING, slotDate: '2026-06-09' },
        { ...SYNTHETIC_BOOKING, slotDate: '2026-06-10', slotStartHour: 14 }, // 14:00 GST already passed
        { ...SYNTHETIC_BOOKING, consentAccepted: false },
        { ...SYNTHETIC_BOOKING, host: 'becky', explicitPackageId: 'curated' },
      ];

      for (const payload of cases) {
        const res = await fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 400);
      }

      assert.equal(store.bookings.size, 0);
      assert.equal(store.publicSlots.size, 0);
      assert.equal(store.privateLocks.size, 0);
    });
  });

  it('releases ONLY owned slots on cancellation/deletion and rejects conflicting reactivation with 409', async () => {
    const store = new TestTransactionalBookingStore();

    await withServer(
      { bookingStore: store, geminiClient: null, ...AUTH_FIXTURES },
      async (baseUrl) => {
        // 1. Create Booking A (15:00-17:00 -> slots 15, 16) and Booking B (17:00-18:00 -> slot 17)
        const resA = await fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...SYNTHETIC_BOOKING,
            name: 'Synthetic Guest A',
            slotStartHour: 15,
            hours: 2,
            expectedTotalAed: 3000,
          }),
        });
        assert.equal(resA.status, 201);
        const { booking: bookingA } = (await resA.json()) as { booking: BookingRequest };

        const resB = await fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...SYNTHETIC_BOOKING,
            name: 'Synthetic Guest B',
            slotStartHour: 17,
            hours: 1,
            expectedTotalAed: 1500,
          }),
        });
        assert.equal(resB.status, 201);
        const { booking: bookingB } = (await resB.json()) as { booking: BookingRequest };

        assert.equal(store.publicSlots.size, 3);

        // 2. Staff confirms Booking A -> slots 15, 16 become confirmed; 17 stays pending
        const confirmA = await fetch(`${baseUrl}/api/staff/bookings/${bookingA.ref}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ status: 'confirmed', depositPaid: true }),
        });
        assert.equal(confirmA.status, 200);
        assert.equal(store.publicSlots.get('2026-06-20_15')?.state, 'confirmed');
        assert.equal(store.publicSlots.get('2026-06-20_16')?.state, 'confirmed');
        assert.equal(store.publicSlots.get('2026-06-20_17')?.state, 'pending');

        // 3. Staff cancels Booking A -> releases ONLY [15, 16]; slot [17] stays owned by Booking B
        const cancelA = await fetch(`${baseUrl}/api/staff/bookings/${bookingA.ref}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ status: 'cancelled' }),
        });
        assert.equal(cancelA.status, 200);
        assert.equal(store.publicSlots.has('2026-06-20_15'), false);
        assert.equal(store.publicSlots.has('2026-06-20_16'), false);
        assert.equal(store.publicSlots.has('2026-06-20_17'), true);
        assert.equal(store.privateLocks.get('2026-06-20_17')?.bookingRef, bookingB.ref);

        // 4. Customer C books freed 15:00-17:00 window -> succeeds (201)
        const resC = await fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...SYNTHETIC_BOOKING,
            name: 'Synthetic Guest C',
            slotStartHour: 15,
            hours: 2,
            expectedTotalAed: 3000,
          }),
        });
        assert.equal(resC.status, 201);
        const { booking: bookingC } = (await resC.json()) as { booking: BookingRequest };
        assert.equal(store.privateLocks.get('2026-06-20_15')?.bookingRef, bookingC.ref);
        assert.equal(store.privateLocks.get('2026-06-20_16')?.bookingRef, bookingC.ref);

        // 5. Reactivating cancelled Booking A must fail with 409 Conflict (C now owns [15, 16])
        const reactivateA = await fetch(`${baseUrl}/api/staff/bookings/${bookingA.ref}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ status: 'confirmed' }),
        });
        assert.equal(reactivateA.status, 409);

        // 6. Deleting cancelled Booking A must NOT touch C's [15, 16] or B's [17]
        const deleteA = await fetch(`${baseUrl}/api/staff/bookings/${bookingA.ref}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer staff-token' },
        });
        assert.equal(deleteA.status, 200);
        assert.equal(store.bookings.has(bookingA.ref), false);
        assert.equal(store.privateLocks.get('2026-06-20_15')?.bookingRef, bookingC.ref);
        assert.equal(store.privateLocks.get('2026-06-20_16')?.bookingRef, bookingC.ref);
        assert.equal(store.privateLocks.get('2026-06-20_17')?.bookingRef, bookingB.ref);
      }
    );
  });

  it('enforces in-flight slot concurrency lock on POST /api/bookings/validate and releases after TTL', async () => {
    const emptyDay: DayAvailability = {
      '12': 'available',
      '13': 'available',
      '14': 'available',
      '15': 'available',
      '16': 'available',
      '17': 'available',
      '18': 'available',
      '19': 'available',
      '20': 'available',
      '21': 'available',
      '22': 'available',
      '23': 'available',
    };

    await withServer(
      {
        bookingStore: null,
        fetchDayAvailability: async () => emptyDay,
        validationHoldTtlMs: 80,
      },
      async (baseUrl) => {
        const race = await Promise.all(
          Array.from({ length: 5 }, (_, idx) =>
            fetch(`${baseUrl}/api/bookings/validate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...SYNTHETIC_BOOKING,
                name: `Starter Racer ${idx + 1}`,
              }),
            })
          )
        );
        const statuses = race.map((r) => r.status);
        assert.equal(statuses.filter((s) => s === 200).length, 1);
        assert.equal(statuses.filter((s) => s === 409).length, 4);

        // Wait for hold TTL expiry -> next validation succeeds again
        await new Promise((resolve) => setTimeout(resolve, 110));
        const afterTtl = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(SYNTHETIC_BOOKING),
        });
        assert.equal(afterTtl.status, 200);
      }
    );
  });

  it('returns honest 503 SERVER_BOOKING_WRITES_UNAVAILABLE when Firebase Admin IAM is absent', async () => {
    await withServer(
      { bookingStore: null, geminiClient: null, ...AUTH_FIXTURES },
      async (baseUrl) => {
        const createRes = await fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(SYNTHETIC_BOOKING),
        });
        assert.equal(createRes.status, 503);
        const createJson = (await createRes.json()) as { code?: string };
        assert.equal(createJson.code, 'SERVER_BOOKING_WRITES_UNAVAILABLE');

        const patchRes = await fetch(`${baseUrl}/api/staff/bookings/HOK-TEST01`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ status: 'confirmed' }),
        });
        assert.equal(patchRes.status, 503);

        const delRes = await fetch(`${baseUrl}/api/staff/bookings/HOK-TEST01`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer staff-token' },
        });
        assert.equal(delRes.status, 503);
      }
    );
  });
});

describe('Priority 2 — Complete Staff Security & RBAC Matrix (401 / 403 / Authorized)', () => {
  it('enforces 401 unauthenticated, 403 non-staff, staff permissions, and admin-only restrictions across all staff routes', async () => {
    const store = new TestTransactionalBookingStore();

    await withServer(
      { bookingStore: store, geminiClient: MOCK_GEMINI, ...AUTH_FIXTURES },
      async (baseUrl) => {
        // Seed one synthetic booking for PATCH/DELETE verification
        const seedRes = await fetch(`${baseUrl}/api/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(SYNTHETIC_BOOKING),
        });
        assert.equal(seedRes.status, 201);
        const { booking: seeded } = (await seedRes.json()) as { booking: BookingRequest };

        const protectedRequests: Array<{
          label: string;
          path: string;
          method: string;
          body?: unknown;
        }> = [
          { label: 'GET /api/staff/me', path: '/api/staff/me', method: 'GET' },
          {
            label: 'PATCH /api/staff/bookings/:ref',
            path: `/api/staff/bookings/${seeded.ref}`,
            method: 'PATCH',
            body: { staffNotes: 'Synthetic check' },
          },
          {
            label: 'DELETE /api/staff/bookings/:ref',
            path: `/api/staff/bookings/${seeded.ref}`,
            method: 'DELETE',
          },
          {
            label: 'POST /api/staff/ai-reply',
            path: '/api/staff/ai-reply',
            method: 'POST',
            body: { booking: seeded, intent: 'confirm' },
          },
          {
            label: 'GET /api/staff/export-archive',
            path: '/api/staff/export-archive',
            method: 'GET',
          },
        ];

        // 1. State 401 — Unauthenticated (no token, bad token, unverified email)
        for (const reqSpec of protectedRequests) {
          for (const authHeader of [undefined, 'Bearer bogus-token', 'Bearer unverified-token']) {
            const headers: Record<string, string> = {};
            if (reqSpec.body) headers['Content-Type'] = 'application/json';
            if (authHeader) headers.Authorization = authHeader;

            const res = await fetch(`${baseUrl}${reqSpec.path}`, {
              method: reqSpec.method,
              headers,
              body: reqSpec.body ? JSON.stringify(reqSpec.body) : undefined,
            });
            assert.equal(
              res.status,
              401,
              `${reqSpec.label} should return 401 for auth=${authHeader ?? 'none'}, got ${res.status}`
            );
          }
        }

        // 2. State 403 — Authenticated verified non-staff user
        for (const reqSpec of protectedRequests) {
          const headers: Record<string, string> = {
            Authorization: 'Bearer non-staff-token',
          };
          if (reqSpec.body) headers['Content-Type'] = 'application/json';

          const res = await fetch(`${baseUrl}${reqSpec.path}`, {
            method: reqSpec.method,
            headers,
            body: reqSpec.body ? JSON.stringify(reqSpec.body) : undefined,
          });
          assert.equal(
            res.status,
            403,
            `${reqSpec.label} should return 403 for verified non-staff user, got ${res.status}`
          );
        }

        // 3. State Authorized (Non-Admin Staff) — permitted on booking/AI routes, 403 on admin-only archive
        const staffMe = await fetch(`${baseUrl}/api/staff/me`, {
          headers: { Authorization: 'Bearer staff-token' },
        });
        assert.equal(staffMe.status, 200);
        const staffMeJson = (await staffMe.json()) as {
          role: string;
          permissions: {
            canManageBookings: boolean;
            canManageCalendar: boolean;
            canUseAiReply: boolean;
            canManageStaffRoster: boolean;
            canDownloadArchive: boolean;
          };
        };
        assert.equal(staffMeJson.role, 'staff');
        assert.equal(staffMeJson.permissions.canManageBookings, true);
        assert.equal(staffMeJson.permissions.canManageCalendar, true);
        assert.equal(staffMeJson.permissions.canUseAiReply, true);
        assert.equal(staffMeJson.permissions.canManageStaffRoster, false);
        assert.equal(staffMeJson.permissions.canDownloadArchive, false);

        const staffArchive = await fetch(`${baseUrl}/api/staff/export-archive`, {
          headers: { Authorization: 'Bearer staff-token' },
        });
        assert.equal(staffArchive.status, 403);

        const staffPatch = await fetch(`${baseUrl}/api/staff/bookings/${seeded.ref}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ staffNotes: 'Verified by staff role' }),
        });
        assert.equal(staffPatch.status, 200);

        // Input validation on PATCH (400 bad ref, 400 bad status, 404 missing booking)
        const badRef = await fetch(`${baseUrl}/api/staff/bookings/INVALID-REF`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ status: 'confirmed' }),
        });
        assert.equal(badRef.status, 400);

        const badStatus = await fetch(`${baseUrl}/api/staff/bookings/${seeded.ref}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ status: 'super_vip_hack' }),
        });
        assert.equal(badStatus.status, 400);

        const missingRef = await fetch(`${baseUrl}/api/staff/bookings/HOK-NONE99`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-token',
          },
          body: JSON.stringify({ status: 'confirmed' }),
        });
        assert.equal(missingRef.status, 404);

        // 4. State Authorized (Primary Admin) — full permissions + archive access
        const adminMe = await fetch(`${baseUrl}/api/staff/me`, {
          headers: { Authorization: 'Bearer admin-token' },
        });
        assert.equal(adminMe.status, 200);
        const adminMeJson = (await adminMe.json()) as {
          role: string;
          permissions: {
            canManageStaffRoster: boolean;
            canDownloadArchive: boolean;
          };
        };
        assert.equal(adminMeJson.role, 'admin');
        assert.equal(adminMeJson.permissions.canManageStaffRoster, true);
        assert.equal(adminMeJson.permissions.canDownloadArchive, true);

        const adminArchive = await fetch(`${baseUrl}/api/staff/export-archive`, {
          headers: { Authorization: 'Bearer admin-token' },
        });
        assert.equal(adminArchive.status, 200);
        assert.equal(adminArchive.headers.get('content-type'), 'application/zip');
        const zipBytes = Buffer.from(await adminArchive.arrayBuffer());
        assert.equal(zipBytes.subarray(0, 4).toString('hex'), '504b0304'); // PK\x03\x04 ZIP header
        assert.ok(zipBytes.length > 10_000);

        // Admin deletes synthetic booking cleanly
        const adminDelete = await fetch(`${baseUrl}/api/staff/bookings/${seeded.ref}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer admin-token' },
        });
        assert.equal(adminDelete.status, 200);
        assert.equal(store.bookings.size, 0);
        assert.equal(store.publicSlots.size, 0);
      }
    );
  });
});
