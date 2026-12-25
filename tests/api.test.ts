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
  assertEnvironmentSeparation,
  loadServerFirebaseConfig,
} from '../src/server/firebaseConfig.ts';
import type { DayAvailability } from '../src/shared/catalog.ts';

async function withTestServer(
  options: CreateAppOptions,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = createApp({
    appEnv: 'staging',
    firebaseConfig: {
      apiKey: 'synthetic-api-key',
      projectId: 'synthetic-staging-project',
      firestoreDatabaseId: '(default)',
      bootstrapAdminEmail: 'admin@synthetic.test',
      source: 'env',
    },
    now: () => new Date('2026-06-10T10:00:00.000Z'),
    retryDelayMs: 0,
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

const VALID_BOOKING_BASE = {
  recordType: 'booking',
  host: 'keysha',
  name: 'Synthetic Guest',
  phone: '+971 50 000 1111',
  note: 'Synthetic test booking request',
  slotDate: '2026-06-15',
  slotStartHour: 15,
  hours: 1,
  explicitPackageId: 'curated',
  selectedServiceIds: ['collar'],
  selectedExtraIds: [],
  outcall: false,
  expectedTotalAed: 1500,
  consentAccepted: true,
};

describe('API Health, Security Headers, and Staging/Production Separation', () => {
  it('returns 200 on GET /health with security headers and no x-powered-by', async () => {
    await withTestServer(
      {
        geminiClient: null,
        fetchDayAvailability: async () => null,
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/health`);
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('x-powered-by'), null);
        assert.equal(res.headers.get('x-app-environment'), 'staging');
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
        assert.equal(
          res.headers.get('cache-control'),
          'no-store, no-cache, must-revalidate, private'
        );

        const data = (await res.json()) as {
          status: string;
          service: string;
          environment: string;
          capabilities: {
            firebaseConfigured: boolean;
            geminiConfigured: boolean;
            serverAuthoritativeBookingWrites: boolean;
          };
        };
        assert.equal(data.status, 'ok');
        assert.equal(data.service, 'house-of-keysha');
        assert.equal(data.environment, 'staging');
        assert.equal(data.capabilities.firebaseConfigured, true);
        assert.equal(data.capabilities.geminiConfigured, false);
        assert.equal(data.capabilities.serverAuthoritativeBookingWrites, false);
      }
    );
  });

  it('blocks production runtime from connecting to designated staging Firebase project', () => {
    assert.throws(
      () =>
        assertEnvironmentSeparation('production', 'hok-staging-proj', {
          FIREBASE_STAGING_PROJECT_ID: 'hok-staging-proj',
        }),
      /Environment isolation error/
    );

    assert.doesNotThrow(() =>
      assertEnvironmentSeparation('production', 'hok-prod-proj', {
        FIREBASE_STAGING_PROJECT_ID: 'hok-staging-proj',
      })
    );

    const cfg = loadServerFirebaseConfig({
      APP_ENV: 'staging',
      FIREBASE_WEB_API_KEY: 'env-key-123',
      FIREBASE_PROJECT_ID: 'hok-staging-proj',
      FIREBASE_DATABASE_ID: '(default)',
      STAFF_BOOTSTRAP_ADMIN_EMAIL: 'owner@synthetic.test',
    });
    assert.equal(cfg.source, 'env');
    assert.equal(cfg.projectId, 'hok-staging-proj');
    assert.equal(cfg.bootstrapAdminEmail, 'owner@synthetic.test');
  });
});

describe('POST /api/bookings/validate hardening', () => {
  it('accepts valid booking, returns authoritative quote, host, and storedPackageId', async () => {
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

    await withTestServer(
      { fetchDayAvailability: async () => emptyDay },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(VALID_BOOKING_BASE),
        });
        assert.equal(res.status, 200);
        const data = (await res.json()) as {
          valid: boolean;
          sanitized: {
            ref: string;
            host: string;
            recordType: string;
            storedPackageId: string;
            totalAed: number;
          };
          quote: { totalAed: number; depositRequired: boolean; depositAed: number };
        };
        assert.equal(data.valid, true);
        assert.match(data.sanitized.ref, /^HOK-[A-Z0-9]{6}$/);
        assert.equal(data.sanitized.host, 'keysha');
        assert.equal(data.sanitized.recordType, 'booking');
        assert.equal(data.sanitized.storedPackageId, 'curated');
        assert.equal(data.sanitized.totalAed, 1500);
        assert.equal(data.quote.depositRequired, false);
        assert.equal(data.quote.depositAed, 0);
      }
    );
  });

  it('rejects unknown package, unknown service, unknown add-on, and tampered price', async () => {
    await withTestServer(
      { fetchDayAvailability: async () => null },
      async (baseUrl) => {
        // Invalid package
        const badPkg = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...VALID_BOOKING_BASE, explicitPackageId: 'fake_vip_pkg' }),
        });
        assert.equal(badPkg.status, 400);

        // Invalid service ID
        const badSvc = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...VALID_BOOKING_BASE, selectedServiceIds: ['unknown_svc'] }),
        });
        assert.equal(badSvc.status, 400);

        // Invalid add-on ID
        const badExtra = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...VALID_BOOKING_BASE, selectedExtraIds: ['free_discount'] }),
        });
        assert.equal(badExtra.status, 400);

        // Tampered price
        const tampered = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...VALID_BOOKING_BASE, expectedTotalAed: 1 }),
        });
        assert.equal(tampered.status, 400);
        const tamperedJson = (await tampered.json()) as { expectedTotalAed?: number };
        assert.equal(tamperedJson.expectedTotalAed, 1500);
      }
    );
  });

  it('enforces duration validation, closing hours, past dates, and host/package matching', async () => {
    await withTestServer(
      { fetchDayAvailability: async () => null },
      async (baseUrl) => {
        // Invalid duration increment
        const badDur = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...VALID_BOOKING_BASE, hours: 1.25 }),
        });
        assert.equal(badDur.status, 400);

        // Extends past 24:00 closing
        const pastClosing = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...VALID_BOOKING_BASE,
            slotStartHour: 22,
            hours: 3,
            expectedTotalAed: 4500,
          }),
        });
        assert.equal(pastClosing.status, 400);

        // Past date rejected
        const pastDate = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...VALID_BOOKING_BASE, slotDate: '2026-06-09' }),
        });
        assert.equal(pastDate.status, 400);

        // Same-day elapsed Dubai GST hour rejected (now = 2026-06-10T10:00Z = 14:00 GST -> 13:00 & 14:00 passed)
        const elapsedToday = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...VALID_BOOKING_BASE,
            slotDate: '2026-06-10',
            slotStartHour: 14,
          }),
        });
        assert.equal(elapsedToday.status, 400);

        // Same-day future Dubai GST hour accepted (15:00 GST > 14:00 GST)
        const futureToday = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...VALID_BOOKING_BASE,
            slotDate: '2026-06-10',
            slotStartHour: 15,
          }),
        });
        assert.equal(futureToday.status, 200);

        // Host / package mismatch rejected (Becky requested for Keysha package)
        const hostMismatch = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...VALID_BOOKING_BASE, host: 'becky', explicitPackageId: 'curated' }),
        });
        assert.equal(hostMismatch.status, 400);

        // Valid Becky package + outcall + deposit (>1 hr)
        const validBecky = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...VALID_BOOKING_BASE,
            host: 'becky',
            explicitPackageId: 'becky_pet',
            selectedServiceIds: ['catgirl'],
            hours: 2,
            outcall: true,
            expectedTotalAed: 2900, // 1200 + 1500 extra hr + 200 outcall
          }),
        });
        assert.equal(validBecky.status, 200);
        const beckyJson = (await validBecky.json()) as {
          sanitized: { host: string; totalAed: number };
          quote: { depositRequired: boolean; depositAed: number };
        };
        assert.equal(beckyJson.sanitized.host, 'becky');
        assert.equal(beckyJson.sanitized.totalAed, 2900);
        assert.equal(beckyJson.quote.depositRequired, true);
        assert.equal(beckyJson.quote.depositAed, 500);
      }
    );
  });

  it('prevents overlapping bookings with HTTP 409 Conflict when availability slot is occupied', async () => {
    const busyDay: DayAvailability = {
      '12': 'available',
      '13': 'available',
      '14': 'available',
      '15': 'available',
      '16': 'pending',
      '17': 'available',
      '18': 'available',
      '19': 'available',
      '20': 'available',
      '21': 'available',
      '22': 'available',
      '23': 'available',
    };

    await withTestServer(
      { fetchDayAvailability: async () => busyDay },
      async (baseUrl) => {
        // 15:00 for 2 hours needs [15, 16]; 16 is pending -> 409 Conflict
        const conflict = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...VALID_BOOKING_BASE,
            slotStartHour: 15,
            hours: 2,
            expectedTotalAed: 3000,
          }),
        });
        assert.equal(conflict.status, 409);
      }
    );
  });

  it('validates unified general enquiries and enforces rate limiting (HTTP 429)', async () => {
    await withTestServer(
      {
        fetchDayAvailability: async () => null,
        rateLimits: { validateMax: 2, windowMs: 60_000 },
      },
      async (baseUrl) => {
        // Short note rejected for enquiry
        const tooShort = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recordType: 'enquiry',
            host: 'duo',
            name: 'Synthetic Guest',
            phone: '+971 50 111 2222',
            note: 'short',
            consentAccepted: true,
          }),
        });
        assert.equal(tooShort.status, 400);

        // Valid enquiry accepted with explicit host and zero total
        const okEnquiry = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recordType: 'enquiry',
            host: 'duo',
            name: 'Synthetic Guest',
            phone: '+971 50 111 2222',
            note: 'Interested in custom duo availability next Thursday evening.',
            consentAccepted: true,
          }),
        });
        assert.equal(okEnquiry.status, 200);
        const enqJson = (await okEnquiry.json()) as {
          sanitized: {
            recordType: string;
            host: string;
            storedPackageId: string;
            totalAed: number;
            slotDate: string;
          };
        };
        assert.equal(enqJson.sanitized.recordType, 'enquiry');
        assert.equal(enqJson.sanitized.host, 'duo');
        assert.equal(enqJson.sanitized.storedPackageId, 'enquiry:duo');
        assert.equal(enqJson.sanitized.totalAed, 0);
        assert.equal(enqJson.sanitized.slotDate, 'Flexible');

        // 3rd request hits rate limit (validateMax: 2)
        const limited = await fetch(`${baseUrl}/api/bookings/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(VALID_BOOKING_BASE),
        });
        assert.equal(limited.status, 429);
        assert.ok(limited.headers.get('retry-after'));
      }
    );
  });
});

describe('Authentication and Staff Authorization (POST /api/staff/ai-reply)', () => {
  const sampleBooking = {
    ref: 'HOK-AUTH01',
    host: 'keysha',
    recordType: 'booking',
    name: 'Synthetic Guest',
    phone: '+971 50 000 1111',
    packageName: '1-Hour Curated',
    hours: 1,
    slotDate: '2026-06-15',
    slotStartHour: 18,
    outcall: false,
    totalAed: 1500,
    services: ['Collar & leash'],
    extras: [],
    note: '',
  };

  const mockGemini: GeminiClientLike = {
    chat: async () => 'Synthetic concierge reply.',
    generateReply: async () => 'Synthetic staff reply for HOK-AUTH01.',
  };

  it('rejects unauthenticated, invalid-token, and unverified users with 401', async () => {
    await withTestServer(
      {
        geminiClient: mockGemini,
        verifyIdToken: async (token): Promise<VerifiedFirebaseUser | null> => {
          if (token === 'unverified-token') {
            return { uid: 'u-1', email: 'unverified@synthetic.test', emailVerified: false };
          }
          return null;
        },
      },
      async (baseUrl) => {
        const noHeader = await fetch(`${baseUrl}/api/staff/ai-reply`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ booking: sampleBooking, intent: 'Confirm' }),
        });
        assert.equal(noHeader.status, 401);

        const badToken = await fetch(`${baseUrl}/api/staff/ai-reply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer invalid-token',
          },
          body: JSON.stringify({ booking: sampleBooking, intent: 'Confirm' }),
        });
        assert.equal(badToken.status, 401);

        const unverified = await fetch(`${baseUrl}/api/staff/ai-reply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer unverified-token',
          },
          body: JSON.stringify({ booking: sampleBooking, intent: 'Confirm' }),
        });
        assert.equal(unverified.status, 401);
      }
    );
  });

  it('enforces staff authorization: 403 for non-staff verified users, 200 for authorized staff', async () => {
    await withTestServer(
      {
        geminiClient: mockGemini,
        verifyIdToken: async (token): Promise<VerifiedFirebaseUser | null> => {
          if (token === 'public-user-token') {
            return { uid: 'pub-1', email: 'guest@synthetic.test', emailVerified: true };
          }
          if (token === 'staff-user-token') {
            return { uid: 'staff-1', email: 'staff@synthetic.test', emailVerified: true };
          }
          return null;
        },
        verifyAuthorizedStaff: async (_token, user) => user.uid === 'staff-1',
      },
      async (baseUrl) => {
        const forbidden = await fetch(`${baseUrl}/api/staff/ai-reply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer public-user-token',
          },
          body: JSON.stringify({ booking: sampleBooking, intent: 'Confirm' }),
        });
        assert.equal(forbidden.status, 403);

        const allowed = await fetch(`${baseUrl}/api/staff/ai-reply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer staff-user-token',
          },
          body: JSON.stringify({ booking: sampleBooking, intent: 'Confirm' }),
        });
        assert.equal(allowed.status, 200);
        const json = (await allowed.json()) as { reply: string };
        assert.equal(json.reply, 'Synthetic staff reply for HOK-AUTH01.');

        // Admin-only archive endpoint rejects unauthenticated (401) and non-admin staff (403)
        const archiveNoAuth = await fetch(`${baseUrl}/api/staff/export-archive`);
        assert.equal(archiveNoAuth.status, 401);

        const archiveNonAdmin = await fetch(`${baseUrl}/api/staff/export-archive`, {
          headers: { Authorization: 'Bearer staff-user-token' },
        });
        assert.equal(archiveNonAdmin.status, 403);
      }
    );
  });

  it('tailors Gemini staff reply prompts for enquiries without quoting 0 AED or 1 hr', async () => {
    let capturedPrompt = '';
    const spyGemini: GeminiClientLike = {
      chat: async () => '',
      generateReply: async (prompt) => {
        capturedPrompt = prompt;
        return 'Hi Synthetic Guest, thank you for your private enquiry for Becky. — House of Keysha';
      },
    };

    await withTestServer(
      {
        geminiClient: spyGemini,
        verifyIdToken: async () => ({
          uid: 'staff-1',
          email: 'staff@synthetic.test',
          emailVerified: true,
        }),
        verifyAuthorizedStaff: async () => true,
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/staff/ai-reply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-staff',
          },
          body: JSON.stringify({
            intent: 'reply to private enquiry',
            booking: {
              ref: 'HOK-ENQ77',
              recordType: 'enquiry',
              host: 'becky',
              name: 'Synthetic Guest',
              phone: '+971 50 000 1111',
              packageName: 'General Enquiry',
              hours: 1,
              slotDate: 'Flexible',
              slotStartHour: null,
              totalAed: 0,
              note: 'Asking about catgirl roleplay next weekend.',
            },
          }),
        });
        assert.equal(res.status, 200);
        assert.ok(capturedPrompt.includes('Requested Host: Becky'));
        assert.ok(capturedPrompt.includes('HOK-ENQ77'));
        assert.ok(!capturedPrompt.includes('Fixed Total: 0 AED'));
        assert.ok(!capturedPrompt.includes('Duration: 1 hr'));
      }
    );
  });
});

describe('Gemini Concierge Error Handling and Quota Protection (POST /api/chat)', () => {
  it('returns 503 when Gemini is unconfigured and 400 on empty or oversized input', async () => {
    await withTestServer({ geminiClient: null }, async (baseUrl) => {
      const empty = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '   ' }),
      });
      assert.equal(empty.status, 400);

      const oversized = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'a'.repeat(1300) }),
      });
      assert.equal(oversized.status, 400);

      const unconfigured = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'What are the rates?' }),
      });
      assert.equal(unconfigured.status, 503);
    });
  });

  it('retries transient 503 errors, redacts leaked keys on persistent failure, and enforces daily quota caps', async () => {
    let attempts = 0;
    const flakyThenFailGemini: GeminiClientLike = {
      chat: async ({ message }) => {
        if (message === 'transient-test') {
          attempts += 1;
          if (attempts === 1) {
            throw new Error('503 Service UNAVAILABLE');
          }
          return 'Recovered after transient retry.';
        }
        throw new Error('Upstream error for key AIzaSySyntheticSecretKey1234567890');
      },
      generateReply: async () => '',
    };

    await withTestServer(
      {
        geminiClient: flakyThenFailGemini,
        rateLimits: { geminiPerIpDailyCap: 2, geminiGlobalDailyCap: 5 },
      },
      async (baseUrl) => {
        // 1st call succeeds after internal transient retry
        const recovered = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'transient-test', history: [] }),
        });
        assert.equal(recovered.status, 200);
        const recJson = (await recovered.json()) as { reply: string };
        assert.equal(recJson.reply, 'Recovered after transient retry.');
        assert.equal(attempts, 2);

        // 2nd call fails with 502 and redacts any API key fragment
        const failed = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'trigger-failure', history: [] }),
        });
        assert.equal(failed.status, 502);
        const failJson = (await failed.json()) as { error: string };
        assert.ok(!failJson.error.includes('AIzaSySyntheticSecretKey'));
        assert.ok(failJson.error.includes('[redacted]'));

        // 3rd call hits per-IP daily quota guard (cap = 2) -> 429
        const quotaBlocked = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'one more', history: [] }),
        });
        assert.equal(quotaBlocked.status, 429);
      }
    );
  });

  it('rejects oversized combined chat history payloads with HTTP 400', async () => {
    const mockGemini: GeminiClientLike = {
      chat: async () => 'ok',
      generateReply: async () => 'ok',
    };

    await withTestServer({ geminiClient: mockGemini }, async (baseUrl) => {
      const longHistory = Array.from({ length: 12 }, (_, idx) => ({
        role: idx % 2 === 0 ? 'user' : 'model',
        text: 'x'.repeat(950),
      }));
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Question with giant history', history: longHistory }),
      });
      assert.equal(res.status, 400);
    });
  });
});
