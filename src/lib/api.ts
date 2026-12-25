import type {
  BookingContextSnapshot,
  BookingRecordType,
  BookingRequest,
  QuoteSummary,
  SessionHost,
} from '../shared/catalog';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof (data as { error?: string }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export interface ValidateBookingPayload {
  recordType?: BookingRecordType;
  host?: SessionHost;
  name: string;
  phone: string;
  note: string;
  slotDate: string;
  slotStartHour: number | null;
  hours: number;
  explicitPackageId: string | null;
  selectedServiceIds: string[];
  selectedExtraIds: string[];
  outcall: boolean;
  expectedTotalAed?: number;
  consentAccepted: boolean;
}

export interface ValidatedBookingResponse {
  valid: true;
  sanitized: {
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
  };
  quote: QuoteSummary;
}

export async function validateBookingOnServer(
  payload: ValidateBookingPayload
): Promise<ValidatedBookingResponse> {
  const res = await fetch('/api/bookings/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<ValidatedBookingResponse>(res);
}

export type ServerBookingCreateResult =
  | { created: true; booking: BookingRequest; quote: QuoteSummary }
  | { created: false; serverWritesUnavailable: true };

export async function createBookingOnServer(
  payload: ValidateBookingPayload
): Promise<ServerBookingCreateResult> {
  const res = await fetch('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    created?: boolean;
    booking?: BookingRequest;
    quote?: QuoteSummary;
    code?: string;
    error?: string;
  };

  if (res.status === 503 && data.code === 'SERVER_BOOKING_WRITES_UNAVAILABLE') {
    return { created: false, serverWritesUnavailable: true };
  }

  if (!res.ok || !data.booking || !data.quote) {
    throw new Error(
      typeof data.error === 'string' ? data.error : `Booking request failed (${res.status})`
    );
  }

  return {
    created: true,
    booking: data.booking,
    quote: data.quote,
  };
}

export async function generateStaffAiReply(
  booking: BookingRequest,
  intent: string,
  idToken: string
): Promise<{ reply: string }> {
  const res = await fetch('/api/staff/ai-reply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ booking, intent }),
  });
  return parseJson<{ reply: string }>(res);
}

export async function sendConciergeMessage(params: {
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  context: BookingContextSnapshot;
}): Promise<{ reply: string }> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJson<{ reply: string }>(res);
}

export async function downloadProjectArchive(idToken: string): Promise<Blob> {
  const res = await fetch('/api/staff/export-archive', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg =
      typeof (data as { error?: string }).error === 'string'
        ? (data as { error: string }).error
        : `Archive download failed (${res.status})`;
    throw new Error(msg);
  }
  return res.blob();
}
