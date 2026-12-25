import express, { type Express } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { buildSecretFreeProjectZip } from './archiveBuilder.ts';
import {
  BRAND_CONFIG,
  EXTRAS,
  FAQ_ITEMS,
  PACKAGES,
  SERVICES,
  calculateQuote,
  checkSlotFit,
  encodeStoredPackageId,
  formatDateDisplay,
  formatHostLabel,
  formatTimeRange,
  generateBookingReference,
  getDubaiNow,
  getRequiredHours,
  isValidSessionHost,
  resolveBookingHost,
} from '../shared/catalog.ts';
import type {
  BookingContextSnapshot,
  BookingRecordType,
  BookingRequest,
  DayAvailability,
  SessionHost,
  SlotOccupancyState,
} from '../shared/catalog.ts';
import {
  loadServerFirebaseConfig,
  resolveServerEnvironment,
} from './firebaseConfig.ts';
import type { ServerEnvironment, ServerFirebaseConfig } from './firebaseConfig.ts';
import {
  DailyQuotaGuard,
  createRateLimiter,
  createSecurityHeadersMiddleware,
  getClientIp,
} from './security.ts';
import {
  BookingNotFoundError,
  SlotConflictError,
  SlotReservationGuard,
  createFirebaseAdminBookingStore,
  type BookingTransactionStore,
  type CreateBookingTransactionInput,
} from './bookingStore.ts';
import type { BookingStatus, QuoteSummary } from '../shared/catalog.ts';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface GeminiClientLike {
  chat(params: {
    systemInstruction: string;
    history: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
    message: string;
  }): Promise<string>;
  generateReply(prompt: string): Promise<string>;
}

export interface CreateAppOptions {
  appEnv?: ServerEnvironment;
  firebaseConfig?: ServerFirebaseConfig;
  geminiClient?: GeminiClientLike | null;
  bookingStore?: BookingTransactionStore | null;
  verifyIdToken?: (idToken: string) => Promise<VerifiedFirebaseUser | null>;
  verifyAuthorizedStaff?: (idToken: string, user: VerifiedFirebaseUser) => Promise<boolean>;
  fetchDayAvailability?: (dateKey: string) => Promise<DayAvailability | null>;
  now?: () => Date;
  retryDelayMs?: number;
  validationHoldTtlMs?: number;
  rateLimits?: {
    healthMax?: number;
    validateMax?: number;
    chatMax?: number;
    staffReplyMax?: number;
    windowMs?: number;
    geminiGlobalDailyCap?: number;
    geminiPerIpDailyCap?: number;
  };
}

function stripControlChars(input: string): string {
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

export function formatGeminiError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // not JSON
  }
  // Never expose API key fragments in client-facing error messages
  return (raw || fallback).replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[redacted]');
}

export async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 2,
  baseDelayMs = 900
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      if (baseDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, attempt * baseDelayMs));
      }
    }
  }
  throw lastError;
}

function createDefaultGeminiClient(): GeminiClientLike | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return {
    async chat({ systemInstruction, history, message }) {
      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        history,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const response = await chat.sendMessage({ message });
      return response.text ?? '';
    },
    async generateReply(prompt) {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      return response.text ?? '';
    },
  };
}

function createDefaultTokenVerifier(firebaseConfig: ServerFirebaseConfig) {
  return async (idToken: string): Promise<VerifiedFirebaseUser | null> => {
    const apiKey = firebaseConfig.apiKey;
    if (!apiKey || !idToken || idToken.length > 4096) return null;

    try {
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
      };
      const user = data.users?.[0];
      if (!user?.localId || !user.email) return null;
      return {
        uid: user.localId,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
      };
    } catch {
      return null;
    }
  };
}

function createDefaultStaffAuthorizer(firebaseConfig: ServerFirebaseConfig) {
  return async (idToken: string, user: VerifiedFirebaseUser): Promise<boolean> => {
    if (!user.emailVerified) return false;
    if (user.email.toLowerCase() === firebaseConfig.bootstrapAdminEmail.toLowerCase()) {
      return true;
    }
    if (!firebaseConfig.projectId) return false;

    try {
      const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(
        firebaseConfig.firestoreDatabaseId
      )}/documents/staff/${encodeURIComponent(user.uid)}`;
      const res = await fetch(docUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!res.ok) return false;
      const payload = (await res.json()) as {
        fields?: { role?: { stringValue?: string } };
      };
      const role = payload.fields?.role?.stringValue;
      return role === 'admin' || role === 'staff';
    } catch {
      return false;
    }
  };
}

function createDefaultAvailabilityFetcher(firebaseConfig: ServerFirebaseConfig) {
  return async (dateKey: string): Promise<DayAvailability | null> => {
    if (!firebaseConfig.projectId) return null;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(
        firebaseConfig.firestoreDatabaseId
      )}/documents:runQuery`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'availability_slots' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'date' },
                op: 'EQUAL',
                value: { stringValue: dateKey },
              },
            },
            limit: 24,
          },
        }),
      });
      if (!res.ok) return null;
      const rows = (await res.json()) as Array<{
        document?: {
          fields?: {
            hour?: { integerValue?: string };
            state?: { stringValue?: string };
          };
        };
      }>;
      const slots: DayAvailability = {};
      for (const hr of BRAND_CONFIG.operatingHours) {
        slots[String(hr)] = 'available';
      }
      for (const row of rows) {
        const fields = row.document?.fields;
        if (!fields) continue;
        const hr = Number(fields.hour?.integerValue);
        const state = fields.state?.stringValue as SlotOccupancyState | undefined;
        if (BRAND_CONFIG.operatingHours.includes(hr) && state) {
          slots[String(hr)] = state;
        }
      }
      return slots;
    } catch {
      return null;
    }
  };
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const appEnv = options.appEnv ?? resolveServerEnvironment();
  const firebaseConfig = options.firebaseConfig ?? loadServerFirebaseConfig();
  const geminiClient =
    options.geminiClient !== undefined ? options.geminiClient : createDefaultGeminiClient();
  const bookingStore =
    options.bookingStore !== undefined
      ? options.bookingStore
      : createFirebaseAdminBookingStore(firebaseConfig);
  const verifyIdToken = options.verifyIdToken ?? createDefaultTokenVerifier(firebaseConfig);
  const verifyAuthorizedStaff =
    options.verifyAuthorizedStaff ?? createDefaultStaffAuthorizer(firebaseConfig);
  const fetchDayAvailability =
    options.fetchDayAvailability ?? createDefaultAvailabilityFetcher(firebaseConfig);
  const nowFn = options.now ?? (() => new Date());
  const retryDelayMs = options.retryDelayMs ?? 900;
  const validationHoldGuard = new SlotReservationGuard(options.validationHoldTtlMs ?? 15_000);

  const rl = options.rateLimits ?? {};
  const healthLimiter = createRateLimiter({
    windowMs: rl.windowMs ?? 60_000,
    maxRequests: rl.healthMax ?? Number(process.env.RATE_LIMIT_HEALTH_MAX || 120),
  });
  const validateLimiter = createRateLimiter({
    windowMs: rl.windowMs ?? 10 * 60_000,
    maxRequests: rl.validateMax ?? Number(process.env.RATE_LIMIT_BOOKING_MAX || 15),
    message: 'Too many booking attempts from this network. Please wait a few minutes before retrying.',
  });
  const chatLimiter = createRateLimiter({
    windowMs: rl.windowMs ?? 15 * 60_000,
    maxRequests: rl.chatMax ?? Number(process.env.RATE_LIMIT_CHAT_MAX || 20),
    message: 'Concierge rate limit reached. Please pause briefly or use the booking calendar directly.',
  });
  const staffReplyLimiter = createRateLimiter({
    windowMs: rl.windowMs ?? 15 * 60_000,
    maxRequests: rl.staffReplyMax ?? Number(process.env.RATE_LIMIT_STAFF_AI_MAX || 30),
  });
  const geminiDailyQuota = new DailyQuotaGuard({
    globalDailyCap: rl.geminiGlobalDailyCap ?? Number(process.env.GEMINI_GLOBAL_DAILY_CAP || 300),
    perIpDailyCap: rl.geminiPerIpDailyCap ?? Number(process.env.GEMINI_IP_DAILY_CAP || 50),
  });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(createSecurityHeadersMiddleware(appEnv));
  app.use(express.json({ limit: '128kb' }));

  // Shared authoritative server-side booking/enquiry payload validator
  type ValidationOutcome =
    | { ok: true; sanitized: CreateBookingTransactionInput; quote: QuoteSummary; requiredHours: number[] }
    | { ok: false; status: number; body: Record<string, unknown> };

  const validateBookingPayload = async (
    rawBody: Record<string, unknown>,
    checkLiveAvailability: boolean
  ): Promise<ValidationOutcome> => {
    const body = rawBody ?? {};
    const rawRecordType = body.recordType ?? 'booking';
    if (rawRecordType !== 'booking' && rawRecordType !== 'enquiry') {
      return {
        ok: false,
        status: 400,
        body: { error: 'Invalid recordType. Expected "booking" or "enquiry".' },
      };
    }
    const recordType: BookingRecordType = rawRecordType;

    const name = typeof body.name === 'string' ? stripControlChars(body.name) : '';
    const phone = typeof body.phone === 'string' ? stripControlChars(body.phone) : '';
    const note = typeof body.note === 'string' ? stripControlChars(body.note) : '';
    const consentAccepted = Boolean(body.consentAccepted);

    if (!consentAccepted) {
      return {
        ok: false,
        status: 400,
        body: {
          error:
            'Please confirm that you are 18+ and agree to our deposit, cancellation, and consent policies.',
        },
      };
    }

    if (name.length < 2 || name.length > 80) {
      return {
        ok: false,
        status: 400,
        body: { error: 'Please enter a valid name or handle (2–80 characters).' },
      };
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (phone.length < 6 || phone.length > 40 || phoneDigits.length < 7 || phoneDigits.length > 16) {
      return {
        ok: false,
        status: 400,
        body: {
          error: 'Please enter a valid international WhatsApp number (e.g., +971 50 123 4567).',
        },
      };
    }

    if (note.length > 600) {
      return { ok: false, status: 400, body: { error: 'Notes must be 600 characters or fewer.' } };
    }

    let requestedHost: SessionHost | null = null;
    if (body.host !== undefined && body.host !== null && body.host !== '') {
      if (!isValidSessionHost(body.host)) {
        return {
          ok: false,
          status: 400,
          body: { error: 'Invalid host selection. Choose keysha, becky, or duo.' },
        };
      }
      requestedHost = body.host;
    }

    if (recordType === 'enquiry') {
      if (note.length < 10) {
        return {
          ok: false,
          status: 400,
          body: {
            error: 'Please include at least 10 characters describing your enquiry or preferred dates.',
          },
        };
      }
      const host: SessionHost = requestedHost ?? 'keysha';
      const ref = generateBookingReference();
      const storedPackageId = encodeStoredPackageId({
        packageId: null,
        host,
        recordType: 'enquiry',
      });
      return {
        ok: true,
        requiredHours: [],
        sanitized: {
          ref,
          recordType: 'enquiry',
          host,
          name,
          phone,
          note,
          slotDate: 'Flexible',
          slotStartHour: null,
          hours: 1,
          packageId: null,
          storedPackageId,
          packageName: 'General Enquiry',
          services: [],
          extras: [],
          outcall: false,
          totalAed: 0,
        },
        quote: {
          totalAed: 0,
          hours: 1,
          matchedPackage: null,
          serviceNames: [],
          extras: [],
          outcall: false,
          depositRequired: false,
          depositAed: 0,
          lines: [],
        },
      };
    }

    const hours = Number(body.hours);
    if (!Number.isFinite(hours) || hours < 0.5 || hours > 8 || Math.round(hours * 2) !== hours * 2) {
      return {
        ok: false,
        status: 400,
        body: { error: 'Duration must be between 0.5 and 8 hours in 30-minute steps.' },
      };
    }

    const validServiceSet = new Set(SERVICES.map((s) => s.id));
    const validExtraSet = new Set(EXTRAS.map((e) => e.id));
    const validPackageSet = new Set(PACKAGES.map((p) => p.id));

    let explicitPackageId: string | null = null;
    if (
      body.explicitPackageId !== undefined &&
      body.explicitPackageId !== null &&
      body.explicitPackageId !== ''
    ) {
      if (typeof body.explicitPackageId !== 'string' || !validPackageSet.has(body.explicitPackageId)) {
        return { ok: false, status: 400, body: { error: 'Invalid session package selected.' } };
      }
      explicitPackageId = body.explicitPackageId;
    }

    let selectedServiceIds: string[] = [];
    if (body.selectedServiceIds !== undefined && body.selectedServiceIds !== null) {
      if (!Array.isArray(body.selectedServiceIds) || body.selectedServiceIds.length > 20) {
        return { ok: false, status: 400, body: { error: 'Invalid services list.' } };
      }
      for (const id of body.selectedServiceIds) {
        if (typeof id !== 'string' || !validServiceSet.has(id)) {
          return {
            ok: false,
            status: 400,
            body: { error: `Unknown service selection: ${String(id).slice(0, 32)}` },
          };
        }
      }
      selectedServiceIds = Array.from(new Set<string>(body.selectedServiceIds));
    }

    let selectedExtraIds: string[] = [];
    if (body.selectedExtraIds !== undefined && body.selectedExtraIds !== null) {
      if (!Array.isArray(body.selectedExtraIds) || body.selectedExtraIds.length > 15) {
        return { ok: false, status: 400, body: { error: 'Invalid add-ons list.' } };
      }
      for (const id of body.selectedExtraIds) {
        if (typeof id !== 'string' || !validExtraSet.has(id)) {
          return {
            ok: false,
            status: 400,
            body: { error: `Unknown add-on selection: ${String(id).slice(0, 32)}` },
          };
        }
      }
      selectedExtraIds = Array.from(new Set<string>(body.selectedExtraIds));
    }

    const resolvedHost = resolveBookingHost({
      explicitPackageId,
      selectedServiceIds,
      selectedExtraIds,
      requestedHost,
    });

    if (requestedHost && requestedHost !== resolvedHost) {
      return {
        ok: false,
        status: 400,
        body: {
          error: `Selected host (${formatHostLabel(requestedHost)}) does not match the chosen package or services (${formatHostLabel(resolvedHost)}).`,
        },
      };
    }

    const slotDate =
      typeof body.slotDate === 'string' && body.slotDate.trim()
        ? body.slotDate.trim()
        : 'Flexible';
    const slotStartHour =
      body.slotStartHour === null || body.slotStartHour === undefined || slotDate === 'Flexible'
        ? null
        : Number(body.slotStartHour);

    let requiredHours: number[] = [];

    if (slotDate !== 'Flexible') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(slotDate)) {
        return {
          ok: false,
          status: 400,
          body: { error: 'Please select a valid date on the calendar.' },
        };
      }
      const dubaiNow = getDubaiNow(nowFn());
      if (slotDate < dubaiNow.dateKey) {
        return {
          ok: false,
          status: 400,
          body: { error: 'Past dates cannot be booked. Please select today or a future date.' },
        };
      }
      if (
        slotStartHour === null ||
        !Number.isInteger(slotStartHour) ||
        !BRAND_CONFIG.operatingHours.includes(slotStartHour)
      ) {
        return {
          ok: false,
          status: 400,
          body: { error: 'Please select an available start hour between 12:00 and 23:00 GST.' },
        };
      }
      if (slotDate === dubaiNow.dateKey && slotStartHour <= dubaiNow.hour) {
        return {
          ok: false,
          status: 400,
          body: {
            error:
              'That Dubai (GST) time slot has already passed today. Please choose a later hour or future date.',
          },
        };
      }
      const maxHour = BRAND_CONFIG.operatingHours[BRAND_CONFIG.operatingHours.length - 1];
      requiredHours = getRequiredHours(slotStartHour, hours);
      if (requiredHours[requiredHours.length - 1] > maxHour) {
        return {
          ok: false,
          status: 400,
          body: {
            error: `A ${hours} hr session starting at ${String(slotStartHour).padStart(2, '0')}:00 extends past 24:00 GST closing.`,
          },
        };
      }

      if (checkLiveAvailability) {
        const daySlots = await fetchDayAvailability(slotDate);
        if (daySlots) {
          const fit = checkSlotFit(daySlots, slotStartHour, hours);
          if (!fit.available) {
            return {
              ok: false,
              status: 409,
              body: {
                error: `Selected time window is unavailable (${fit.reason ?? 'slot conflict'}). Please pick another open slot.`,
              },
            };
          }
        }
      }
    }

    const outcall = Boolean(body.outcall);
    const quote = calculateQuote({
      hours,
      selectedServiceIds,
      selectedExtraIds,
      outcall,
      explicitPackageId,
    });

    const rawSubmittedTotal =
      body.expectedTotalAed !== undefined ? body.expectedTotalAed : body.totalAed;
    if (rawSubmittedTotal !== undefined && rawSubmittedTotal !== null) {
      const parsedTotal = Number(rawSubmittedTotal);
      if (!Number.isFinite(parsedTotal) || Math.round(parsedTotal) !== quote.totalAed) {
        return {
          ok: false,
          status: 400,
          body: {
            error: 'Submitted total does not match authoritative fixed catalog pricing.',
            expectedTotalAed: quote.totalAed,
          },
        };
      }
    }

    const ref = generateBookingReference();
    const matchedPkgId = quote.matchedPackage?.id ?? null;
    const storedPackageId = encodeStoredPackageId({
      packageId: matchedPkgId,
      host: resolvedHost,
      recordType: 'booking',
    });

    return {
      ok: true,
      requiredHours,
      sanitized: {
        ref,
        recordType: 'booking',
        host: resolvedHost,
        name,
        phone,
        note,
        slotDate,
        slotStartHour: slotDate === 'Flexible' ? null : slotStartHour,
        hours,
        packageId: matchedPkgId,
        storedPackageId,
        packageName: quote.matchedPackage?.name ?? 'Custom Session',
        services: quote.serviceNames,
        extras: quote.extras.map((ex) => ex.name),
        outcall,
        totalAed: quote.totalAed,
      },
      quote,
    };
  };

  // 0. Health probe endpoint (reconciled with staging API requirements)
  app.get('/health', healthLimiter, (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'house-of-keysha',
      environment: appEnv,
      timestamp: nowFn().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      capabilities: {
        firebaseConfigured: Boolean(firebaseConfig.projectId && firebaseConfig.apiKey),
        firebaseConfigSource: firebaseConfig.source,
        geminiConfigured: Boolean(geminiClient),
        serverAuthoritativeBookingWrites: Boolean(bookingStore),
      },
    });
  });

  // 1a. Authoritative Server-Side Transactional Booking Creation (Firebase Admin ACID Transaction)
  app.post('/api/bookings', validateLimiter, async (req, res) => {
    if (!bookingStore) {
      res.status(503).json({
        code: 'SERVER_BOOKING_WRITES_UNAVAILABLE',
        error:
          'Server-authoritative transactional booking writes require Firebase Admin IAM credentials (roles/datastore.user on a Blaze project).',
      });
      return;
    }

    const result = await validateBookingPayload(req.body ?? {}, false);
    if (!result.ok) {
      res.status(result.status).json(result.body);
      return;
    }

    try {
      const booking = await bookingStore.createBookingAtomic(result.sanitized);
      res.status(201).json({
        created: true,
        booking,
        quote: result.quote,
      });
    } catch (err) {
      if (err instanceof SlotConflictError) {
        res.status(409).json({ error: err.message });
        return;
      }
      console.error(
        'Server transactional booking create failed:',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'Unable to complete booking transaction. Please retry.' });
    }
  });

  // 1b. Hardened Server-Side Booking & General Enquiry Validation Endpoint (with in-flight slot lock)
  app.post('/api/bookings/validate', validateLimiter, async (req, res) => {
    const result = await validateBookingPayload(req.body ?? {}, true);
    if (!result.ok) {
      res.status(result.status).json(result.body);
      return;
    }

    // In-flight concurrency guard prevents simultaneous callers from both passing validation for the same slot
    if (result.sanitized.recordType === 'booking' && result.requiredHours.length > 0) {
      const lock = validationHoldGuard.tryAcquire(result.sanitized.slotDate, result.requiredHours);
      if (!lock.ok) {
        res.status(409).json({
          error: `Time slot ${String(lock.conflictHour).padStart(2, '0')}:00 on ${result.sanitized.slotDate} is currently being reserved by another guest. Please pick another open slot.`,
        });
        return;
      }
    }

    res.status(200).json({
      valid: true,
      sanitized: result.sanitized,
      quote: result.quote,
    });
  });

  // 2. Context-Aware Multi-Turn Gemini Concierge Chatbot (rate-limited + daily quota protected)
  app.post('/api/chat', chatLimiter, async (req, res) => {
    const body = req.body ?? {};
    if (typeof body.message !== 'string') {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    const trimmedRaw = stripControlChars(body.message);
    if (!trimmedRaw) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    if (trimmedRaw.length > 1200) {
      res.status(400).json({ error: 'Message is too long (maximum 1,200 characters).' });
      return;
    }
    const message = trimmedRaw;
    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const context = (body.context ?? {}) as Partial<BookingContextSnapshot>;

    if (!geminiClient) {
      res.status(503).json({
        error: 'Concierge AI service is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const quotaCheck = geminiDailyQuota.consume(getClientIp(req));
    if (!quotaCheck.allowed) {
      res.status(429).json({ error: quotaCheck.reason });
      return;
    }

    const sanitizedHistory = (rawHistory as unknown[])
      .filter(
        (m: unknown): m is { role: 'user' | 'model'; text: string } =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'model') &&
          typeof (m as { text?: string }).text === 'string' &&
          (m as { text: string }).text.trim().length > 0
      )
      .slice(-12)
      .map((m) => ({
        role: m.role,
        parts: [{ text: stripControlChars(m.text).slice(0, 1000) }],
      }));

    const combinedChars =
      message.length +
      sanitizedHistory.reduce((sum, turn) => sum + turn.parts[0].text.length, 0);
    if (combinedChars > 10_000) {
      res.status(400).json({
        error: 'Conversation history is too large. Please clear chat history and start a new thread.',
      });
      return;
    }

    const focusHours = typeof context.hours === 'number' && context.hours >= 0.5 ? context.hours : 1;

    const packagesText = PACKAGES.map((p) => {
      const hostLabel = formatHostLabel(p.host);
      return `- ${p.name} [${hostLabel}]: ${p.price} AED (${p.defaultHours} hr) — ${p.desc} Includes: ${p.services.join(', ')}.`;
    }).join('\n');

    const keyshaServiceList = SERVICES.filter((s) => s.host === 'keysha')
      .map((s) => s.name)
      .join(', ');
    const beckyServiceList = SERVICES.filter((s) => s.host === 'becky')
      .map((s) => s.name)
      .join(', ');

    const extrasText = EXTRAS.map((e) => `- ${e.name}: +${e.price} AED`).join('\n');
    const faqText = FAQ_ITEMS.map((f) => `Q: ${f.q}\nA: ${f.a}`).join('\n');

    const selectedSlotText =
      context.selectedDate &&
      context.selectedDate !== 'Flexible' &&
      context.selectedHour !== null &&
      context.selectedHour !== undefined
        ? `${formatDateDisplay(context.selectedDate)} (${context.selectedDate}) at ${formatTimeRange(
            context.selectedHour,
            focusHours
          )}`
        : context.selectedDate === 'Flexible'
          ? 'Flexible schedule'
          : context.selectedDate
            ? `${formatDateDisplay(context.selectedDate)} (${context.selectedDate}), no time slot picked yet`
            : 'No date or time slot selected yet';

    const systemInstruction = `You are the Private Concierge for House of Keysha in Dubai.
Your tone is poised, polished, discreet, respectful, and concise (2 to 5 crisp sentences unless the client asks for a full breakdown).
Never reveal private data about other clients. Only refer to calendar times as open or unavailable.
Never negotiate prices — all prices are strictly fixed. All clients must be 18+ and abide by mutual consent, safewords, and deposit/cancellation policies.
Always be crystal clear about which services Mistress Keysha offers versus which services Becky offers, and how clients can combine both in a Royal Duo session.

FIXED CATALOG & POLICIES:
Base hourly rate: ${BRAND_CONFIG.baseHourly} AED/hr (USD approx conversion: 1 AED = ${BRAND_CONFIG.usdRate} USD)
Outcall fee (Dubai): +${BRAND_CONFIG.outcallFee} AED
Deposit policy: ${BRAND_CONFIG.deposit} AED deposit required to lock any session longer than ${BRAND_CONFIG.depositThresholdHours} hour.
Operating hours: 12:00 – 23:00 Dubai time (GST).

Signature Packages (by Host):
${packagesText}

Mistress Keysha Services (Domination & Control): ${keyshaServiceList}
Becky Services (Oral, Pet Roleplay & Filmed Muse): ${beckyServiceList}

Optional Extras:
${extrasText}

Policies & FAQ:
${faqText}

LIVE CLIENT SESSION CONTEXT:
- Active Package: ${context.activePackageName || 'Custom Session'}
- Duration: ${focusHours} hr
- Selected Services: ${context.services?.length ? context.services.join(', ') : 'None selected yet'}
- Selected Extras: ${context.extras?.length ? context.extras.join(', ') : 'None'}
- Location: ${context.outcall ? `Outcall (+${BRAND_CONFIG.outcallFee} AED)` : 'Private Incall Suite (Dubai)'}
- Live Quote Total: ${context.totalAed ?? BRAND_CONFIG.baseHourly} AED (Viewing in ${context.currency ?? 'AED'})
- Deposit Required: ${context.depositRequired ? `Yes (${BRAND_CONFIG.deposit} AED)` : 'No (1 hr or under)'}
- Selected Calendar Slot: ${selectedSlotText}
${context.openSlotsSummary ? `- Live Availability Snapshot: ${context.openSlotsSummary}` : ''}

Guide the client clearly using their live quote and real-time availability. Encourage them to click an open slot in the calendar and press "Request Booking" to generate their HOK reference. Write in clean plain text without markdown symbols.`;

    try {
      const rawReply = await withGeminiRetry(
        () =>
          geminiClient.chat({
            systemInstruction,
            history: sanitizedHistory,
            message,
          }),
        2,
        retryDelayMs
      );
      const reply =
        rawReply.replace(/\*\*(.*?)\*\*/g, '$1').trim() ||
        'I am here to assist with your booking or availability questions.';
      res.status(200).json({ reply });
    } catch (error) {
      const detail = formatGeminiError(error, 'Unable to reach Gemini service.');
      console.error('Gemini chat error:', detail);
      res.status(502).json({ error: `Concierge temporarily unavailable: ${detail}` });
    }
  });

  // 3. Authenticated Staff AI Reply Composer (Firebase ID token + staff RBAC + rate-limited)
  app.post('/api/staff/ai-reply', staffReplyLimiter, async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyIdToken(token);
    if (!verifiedUser || !verifiedUser.emailVerified) {
      res.status(401).json({ error: 'Staff authentication required.' });
      return;
    }

    const isStaff = await verifyAuthorizedStaff(token, verifiedUser);
    if (!isStaff) {
      res.status(403).json({ error: 'Authorized staff role required.' });
      return;
    }

    const body = req.body ?? {};
    const booking = body.booking as Partial<BookingRequest> | undefined;
    const intent = typeof body.intent === 'string' ? stripControlChars(body.intent).slice(0, 60) : 'confirm';

    if (!booking || typeof booking.ref !== 'string' || !booking.ref.trim()) {
      res.status(400).json({ error: 'A valid booking request is required.' });
      return;
    }

    if (!geminiClient) {
      res.status(503).json({
        error: 'Gemini API key is not configured. You can still use the instant reply templates.',
      });
      return;
    }

    const isEnquiry = booking.recordType === 'enquiry';
    const safeHours = typeof booking.hours === 'number' && Number.isFinite(booking.hours) ? booking.hours : 1;
    const safeTotal = typeof booking.totalAed === 'number' && Number.isFinite(booking.totalAed) ? booking.totalAed : 0;
    const safeExtras = Array.isArray(booking.extras)
      ? booking.extras.filter((ex): ex is string => typeof ex === 'string').slice(0, 15)
      : [];
    const safeSlotDate = typeof booking.slotDate === 'string' ? booking.slotDate : 'Flexible';
    const safeSlotHour = typeof booking.slotStartHour === 'number' ? booking.slotStartHour : null;
    const safeHost = isValidSessionHost(booking.host) ? formatHostLabel(booking.host) : 'Mistress Keysha';
    const safeRef = stripControlChars(booking.ref).slice(0, 32);
    const safeClientName =
      typeof booking.name === 'string' ? stripControlChars(booking.name).slice(0, 80) : 'Client';
    const safeClientNote =
      typeof booking.note === 'string' && booking.note.trim()
        ? stripControlChars(booking.note).slice(0, 400)
        : 'None';

    const scheduleStr =
      safeSlotDate === 'Flexible' || safeSlotHour === null
        ? 'Flexible schedule'
        : `${formatDateDisplay(safeSlotDate)} · ${formatTimeRange(safeSlotHour, safeHours)}`;

    const prompt = isEnquiry
      ? `Draft a concise, polished, luxury concierge WhatsApp message from House of Keysha (Dubai) replying to a client's private general enquiry.
Intent: ${intent}
Enquiry Details:
- Reference: ${safeRef}
- Requested Host: ${safeHost}
- Client Name: ${safeClientName}
- Enquiry Note: ${safeClientNote}

Do not invent prices or promise specific time slots. Ask for their preferred Dubai dates/duration if needed. Write ONLY the plain-text WhatsApp message (no markdown, no quotes, under 90 words). Sign off with "— House of Keysha".`
      : `Draft a concise, polished, luxury concierge WhatsApp message from House of Keysha (Dubai) to a client regarding their private appointment reservation.
Intent: ${intent}
Appointment Details:
- Reference: ${safeRef}
- Host: ${safeHost}
- Client Name: ${safeClientName}
- Tier: ${typeof booking.packageName === 'string' ? stripControlChars(booking.packageName).slice(0, 80) : 'Custom Session'}
- Duration: ${safeHours} hr
- Schedule: ${scheduleStr}
- Add-ons: ${safeExtras.join(', ') || 'None'}
- Location: ${booking.outcall ? 'Dubai Outcall (+200 AED included)' : 'Private Incall Suite'}
- Fixed Total: ${safeTotal.toLocaleString('en-US')} AED
- Deposit Policy: ${safeHours > 1 ? '500 AED deposit required to lock the slot' : 'No deposit required for 1 hr or under'}
- Client Note: ${safeClientNote}

Write ONLY the plain-text WhatsApp message (no markdown, no quotes, under 90 words). Sign off with "— House of Keysha".`;

    try {
      const rawReply = await withGeminiRetry(
        () => geminiClient.generateReply(prompt),
        2,
        retryDelayMs
      );
      const reply = rawReply.replace(/\*\*(.*?)\*\*/g, '$1').trim();
      if (!reply) {
        res.status(502).json({ error: 'Empty draft returned by Gemini.' });
        return;
      }
      res.status(200).json({ reply });
    } catch (error) {
      const detail = formatGeminiError(error, 'Unable to generate reply.');
      console.error('Gemini staff reply error:', detail);
      res.status(502).json({ error: `AI drafting temporarily unavailable: ${detail}` });
    }
  });

  // 4. Admin-Only Secret-Free Project Archive Download (Zero Public Exposure)
  app.get('/api/staff/export-archive', staffReplyLimiter, async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyIdToken(token);
    if (!verifiedUser || !verifiedUser.emailVerified) {
      res.status(401).json({ error: 'Staff authentication required.' });
      return;
    }

    const isPrimaryAdmin =
      verifiedUser.email.toLowerCase() === firebaseConfig.bootstrapAdminEmail.toLowerCase();
    const isStaff = await verifyAuthorizedStaff(token, verifiedUser);
    if (!isStaff || !isPrimaryAdmin) {
      res.status(403).json({ error: 'Primary administrator authorization required.' });
      return;
    }

    try {
      const { buffer } = buildSecretFreeProjectZip(process.cwd());
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="house-of-keysha-ai-studio-export.zip"'
      );
      res.setHeader('Content-Length', String(buffer.length));
      res.status(200).send(buffer);
    } catch (err) {
      console.error(
        'Export archive generation failed:',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'Unable to generate project export archive.' });
    }
  });

  // 5. Protected Staff Identity & RBAC Permission Introspection (401 / 403 / 200)
  app.get('/api/staff/me', staffReplyLimiter, async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyIdToken(token);
    if (!verifiedUser || !verifiedUser.emailVerified) {
      res.status(401).json({ error: 'Staff authentication required.' });
      return;
    }

    const isStaff = await verifyAuthorizedStaff(token, verifiedUser);
    if (!isStaff) {
      res.status(403).json({ error: 'Authorized staff role required.' });
      return;
    }

    const isPrimaryAdmin =
      verifiedUser.email.toLowerCase() === firebaseConfig.bootstrapAdminEmail.toLowerCase();

    res.status(200).json({
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      role: isPrimaryAdmin ? 'admin' : 'staff',
      permissions: {
        canManageBookings: true,
        canManageCalendar: true,
        canUseAiReply: true,
        canManageStaffRoster: isPrimaryAdmin,
        canDownloadArchive: isPrimaryAdmin,
      },
    });
  });

  // 6. Staff Transactional Booking Update & Owned-Slot Cancellation (401 / 403 / 200 / 409)
  app.patch('/api/staff/bookings/:ref', staffReplyLimiter, async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyIdToken(token);
    if (!verifiedUser || !verifiedUser.emailVerified) {
      res.status(401).json({ error: 'Staff authentication required.' });
      return;
    }

    const isStaff = await verifyAuthorizedStaff(token, verifiedUser);
    if (!isStaff) {
      res.status(403).json({ error: 'Authorized staff role required.' });
      return;
    }

    if (!bookingStore) {
      res.status(503).json({
        code: 'SERVER_BOOKING_WRITES_UNAVAILABLE',
        error: 'Server-authoritative booking mutations require Firebase Admin IAM credentials.',
      });
      return;
    }

    const bookingRef = String(req.params.ref ?? '').trim();
    if (!/^HOK-[A-Z0-9]{4,12}$/.test(bookingRef)) {
      res.status(400).json({ error: 'Invalid booking reference format.' });
      return;
    }

    const body = req.body ?? {};
    const patch: { status?: BookingStatus; depositPaid?: boolean; staffNotes?: string } = {};

    if (body.status !== undefined) {
      const validStatuses: BookingStatus[] = ['new', 'pending', 'confirmed', 'completed', 'cancelled'];
      if (typeof body.status !== 'string' || !validStatuses.includes(body.status as BookingStatus)) {
        res.status(400).json({ error: 'Invalid booking status value.' });
        return;
      }
      patch.status = body.status as BookingStatus;
    }
    if (body.depositPaid !== undefined) {
      if (typeof body.depositPaid !== 'boolean') {
        res.status(400).json({ error: 'depositPaid must be a boolean.' });
        return;
      }
      patch.depositPaid = body.depositPaid;
    }
    if (body.staffNotes !== undefined) {
      if (typeof body.staffNotes !== 'string' || body.staffNotes.length > 1200) {
        res.status(400).json({ error: 'staffNotes must be a string up to 1,200 characters.' });
        return;
      }
      patch.staffNotes = body.staffNotes;
    }

    try {
      const booking = await bookingStore.updateBookingStatusAtomic(bookingRef, patch);
      res.status(200).json({ updated: true, booking });
    } catch (err) {
      if (err instanceof BookingNotFoundError) {
        res.status(404).json({ error: err.message });
        return;
      }
      if (err instanceof SlotConflictError) {
        res.status(409).json({ error: err.message });
        return;
      }
      console.error(
        'Staff transactional update failed:',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'Unable to update booking transactionally.' });
    }
  });

  // 7. Staff Transactional Booking Deletion & Owned-Slot Release (401 / 403 / 200)
  app.delete('/api/staff/bookings/:ref', staffReplyLimiter, async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verifiedUser = await verifyIdToken(token);
    if (!verifiedUser || !verifiedUser.emailVerified) {
      res.status(401).json({ error: 'Staff authentication required.' });
      return;
    }

    const isStaff = await verifyAuthorizedStaff(token, verifiedUser);
    if (!isStaff) {
      res.status(403).json({ error: 'Authorized staff role required.' });
      return;
    }

    if (!bookingStore) {
      res.status(503).json({
        code: 'SERVER_BOOKING_WRITES_UNAVAILABLE',
        error: 'Server-authoritative booking mutations require Firebase Admin IAM credentials.',
      });
      return;
    }

    const bookingRef = String(req.params.ref ?? '').trim();
    if (!/^HOK-[A-Z0-9]{4,12}$/.test(bookingRef)) {
      res.status(400).json({ error: 'Invalid booking reference format.' });
      return;
    }

    try {
      await bookingStore.deleteBookingAtomic(bookingRef);
      res.status(200).json({ deleted: true, ref: bookingRef });
    } catch (err) {
      if (err instanceof BookingNotFoundError) {
        res.status(404).json({ error: err.message });
        return;
      }
      console.error(
        'Staff transactional delete failed:',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'Unable to delete booking transactionally.' });
    }
  });

  return app;
}
