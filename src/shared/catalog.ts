export type CurrencyCode = 'AED' | 'USD';

export type BookingStatus = 'new' | 'pending' | 'confirmed' | 'completed' | 'cancelled';

export const BOOKING_STATUSES: BookingStatus[] = [
  'new',
  'pending',
  'confirmed',
  'completed',
  'cancelled',
];

export type SlotOccupancyState = 'available' | 'pending' | 'confirmed' | 'blocked';

export type SessionHost = 'keysha' | 'becky' | 'duo';

export type BookingRecordType = 'booking' | 'enquiry';

export interface SessionPackage {
  id: string;
  name: string;
  host: SessionHost;
  price: number;
  defaultHours: number;
  tag: string;
  featured?: boolean;
  desc: string;
  services: string[];
}

export interface SessionService {
  id: string;
  name: string;
  host: 'keysha' | 'becky';
}

export interface SessionExtra {
  id: string;
  name: string;
  price: number;
  host?: SessionHost;
}

export interface BookingRequest {
  ref: string;
  createdAt: string;
  updatedAt: string;
  status: BookingStatus;
  recordType: BookingRecordType;
  host: SessionHost;
  depositPaid: boolean;
  name: string;
  phone: string;
  slotDate: string; // 'YYYY-MM-DD' or 'Flexible'
  slotStartHour: number | null; // 12..23 or null if Flexible
  hours: number;
  packageId: string | null;
  packageName: string;
  services: string[];
  extras: string[];
  outcall: boolean;
  totalAed: number;
  note: string;
  staffNotes: string;
}

export interface PublicSettings {
  whatsappNumber: string;
  businessLabel: string;
  updatedAt?: string;
}

/** Public business contact points. These are manual customer handoffs, not API credentials. */
export const BUSINESS_CONTACTS = {
  whatsappNumber: '97154783323',
  whatsappUrl: 'https://wa.me/97154783323',
  telegramHandle: '@keysha_zara',
  telegramUrl: 'https://t.me/keysha_zara',
} as const;

export interface StaffMember {
  uid: string;
  email: string;
  role: 'admin' | 'staff';
  createdAt: string;
}

export interface DayAvailability {
  [hour: string]: SlotOccupancyState;
}

export interface QuoteLine {
  label: string;
  detail: string;
  amountAed: number;
}

export interface QuoteSummary {
  totalAed: number;
  hours: number;
  matchedPackage: SessionPackage | null;
  serviceNames: string[];
  extras: SessionExtra[];
  outcall: boolean;
  depositRequired: boolean;
  depositAed: number;
  lines: QuoteLine[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export interface BookingContextSnapshot {
  activePackageName: string | null;
  hours: number;
  services: string[];
  extras: string[];
  outcall: boolean;
  totalAed: number;
  currency: CurrencyCode;
  selectedDate: string | null;
  selectedHour: number | null;
  depositRequired: boolean;
  openSlotsSummary?: string;
}

export const BRAND_CONFIG = {
  brand: 'House of Keysha',
  fullName: 'House of Keysha Empire',
  city: 'Dubai',
  timezone: 'GST',
  currency: 'AED' as CurrencyCode,
  usdRate: 0.2723,
  outcallFee: 200,
  deposit: 500,
  depositThresholdHours: 1,
  baseHourly: 1500,
  operatingHours: [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] as number[],
  bootstrapAdminEmail: 'zarathebosslady18@gmail.com',
};

export const PACKAGES: SessionPackage[] = [
  {
    id: 'taste',
    name: '30-Minute Taste',
    host: 'keysha',
    price: 800,
    defaultHours: 0.5,
    tag: 'Entry',
    desc: 'A focused private introduction with Mistress Keysha built around one core domination dynamic.',
    services: ['Foot worship', 'Collar & leash', 'Verbal degradation'],
  },
  {
    id: 'curated',
    name: '1-Hour Curated',
    host: 'keysha',
    price: 1500,
    defaultHours: 1,
    tag: 'Signature',
    featured: true,
    desc: 'A tailored private hour with Mistress Keysha built around your exact domination requests and unhurried aftercare.',
    services: ['Collar & leash', 'Foot worship', 'Orgasm denial', 'Verbal degradation'],
  },
  {
    id: 'puppet',
    name: 'Puppet Training',
    host: 'keysha',
    price: 900,
    defaultHours: 1,
    tag: 'Power',
    desc: 'Strict obedience, collar protocol, and commanding verbal control led by Mistress Keysha.',
    services: ['Collar & leash', 'Face slapping', 'Verbal degradation'],
  },
  {
    id: 'doll',
    name: 'Broken Doll',
    host: 'keysha',
    price: 1900,
    defaultHours: 1.5,
    tag: 'Heavy',
    desc: 'Structured objectification, bondage, and restraint by Mistress Keysha for experienced clients.',
    services: ['Bondage & gag', 'Orgasm denial', 'Pony play', 'Impact play'],
  },
  {
    id: 'god',
    name: 'God Mode',
    host: 'keysha',
    price: 3500,
    defaultHours: 2,
    tag: 'All Access',
    desc: 'Unrestricted access to Mistress Keysha’s complete domination menu within agreed limits and extended aftercare.',
    services: ['Collar & leash', 'Bondage & gag', 'Impact play', 'Orgasm denial', 'Foot worship'],
  },
  {
    id: 'becky_pet',
    name: "Becky's Pet & Catgirl",
    host: 'becky',
    price: 1200,
    defaultHours: 1,
    tag: 'Becky Signature',
    featured: true,
    desc: 'Playful, devoted catgirl & pet roleplay session with Becky featuring sensual worship and attentive service.',
    services: ['Catgirl & pet roleplay', 'Sensual pet & worship', 'Blowjob'],
  },
  {
    id: 'dumpster',
    name: 'Cum Dumpster',
    host: 'becky',
    price: 1400,
    defaultHours: 1,
    tag: 'Becky Oral',
    desc: 'Direct, intense oral-focused session exclusively with Becky and zero hesitation.',
    services: ['Deep throat', 'Blowjob', 'Facial worship', 'Rimming'],
  },
  {
    id: 'pornstar',
    name: 'Pornstar',
    host: 'becky',
    price: 2500,
    defaultHours: 2,
    tag: 'Becky Filmed',
    desc: 'Private filmed showcase with Becky, curated wardrobe changes, and full production control.',
    services: ['Deep throat', 'Blowjob', 'Facial worship', 'Private filmed showcase'],
  },
  {
    id: 'royal_duo',
    name: 'Royal Duo: Keysha & Becky',
    host: 'duo',
    price: 2700,
    defaultHours: 1.5,
    tag: 'Keysha + Becky',
    featured: true,
    desc: 'Mistress Keysha commands the suite while Becky serves at her side—combining sovereign authority with devoted pet play.',
    services: ['Collar & leash', 'Foot worship', 'Blowjob', 'Sensual pet & worship'],
  },
];

export const SERVICES: SessionService[] = [
  // Mistress Keysha — Domination, Discipline & Power Control
  { id: 'collar', name: 'Collar & leash', host: 'keysha' },
  { id: 'slap', name: 'Face slapping', host: 'keysha' },
  { id: 'bond', name: 'Bondage & gag', host: 'keysha' },
  { id: 'denial', name: 'Orgasm denial', host: 'keysha' },
  { id: 'pony', name: 'Pony play', host: 'keysha' },
  { id: 'degrade', name: 'Verbal degradation', host: 'keysha' },
  { id: 'foot', name: 'Foot worship', host: 'keysha' },
  { id: 'impact', name: 'Impact play', host: 'keysha' },

  // Becky — Oral, Pet Roleplay & Sensual Muse
  { id: 'deep', name: 'Deep throat', host: 'becky' },
  { id: 'bj', name: 'Blowjob', host: 'becky' },
  { id: 'facial', name: 'Facial worship', host: 'becky' },
  { id: 'rim', name: 'Rimming', host: 'becky' },
  { id: 'catgirl', name: 'Catgirl & pet roleplay', host: 'becky' },
  { id: 'pet_worship', name: 'Sensual pet & worship', host: 'becky' },
  { id: 'filmed_muse', name: 'Private filmed showcase', host: 'becky' },
];

export const EXTRAS: SessionExtra[] = [
  { id: 'duo_becky', name: 'Upgrade to Duo with Becky', price: 1200, host: 'duo' },
  { id: 'outfit', name: 'Specific outfit', price: 150 },
  { id: 'name', name: 'She says your name', price: 100 },
  { id: 'script', name: 'You write the script', price: 200 },
  { id: 'time', name: 'Extra 15 minutes', price: 250 },
  { id: 'cat', name: 'Custom Catgirl wardrobe', price: 300, host: 'becky' },
];

export const FAQ_ITEMS = [
  {
    q: 'Is everything completely discreet?',
    a: 'Yes. All correspondence and booking submissions are strictly confidential and stored securely in private staff-only records. No public profiles are ever linked, and verification is handled privately.',
  },
  {
    q: 'How does booking through the calendar work?',
    a: 'Select a Signature Session or configure your custom duration, services, and add-ons, then choose an open date and time slot on the live calendar. Upon submission, your slot is held and an instant HOK reference is generated for WhatsApp confirmation.',
  },
  {
    q: 'Is a deposit required?',
    a: 'Sessions exceeding 1 hour require a 500 AED deposit to lock your calendar slot. Deposits are applied toward your session total and are non-negotiable.',
  },
  {
    q: 'Do you offer both Incall and Outcall in Dubai?',
    a: 'Both are available. Incall takes place in a private luxury suite (exact address is shared only after confirmation and deposit). Outcall across central Dubai carries a fixed +200 AED travel fee.',
  },
  {
    q: 'What are the safety, consent, and boundary protocols?',
    a: 'All sessions are strictly consensual between verified adults (18+). Hard limits, safewords, and health hygiene standards are confirmed before every appointment and respected at all times.',
  },
];

export function formatMoney(aedAmount: number, currency: CurrencyCode = 'AED'): string {
  if (currency === 'USD') {
    const usd = Math.round(aedAmount * BRAND_CONFIG.usdRate);
    return `$${usd.toLocaleString('en-US')}`;
  }
  return `${Math.round(aedAmount).toLocaleString('en-US')} AED`;
}

export function formatMoneyRaw(aedAmount: number, currency: CurrencyCode = 'AED'): string {
  if (currency === 'USD') {
    return Math.round(aedAmount * BRAND_CONFIG.usdRate).toLocaleString('en-US');
  }
  return Math.round(aedAmount).toLocaleString('en-US');
}

export function formatHourLabel(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  return `${String(normalized).padStart(2, '0')}:00`;
}

export function formatTimeRange(startHour: number | null, durationHours: number): string {
  if (startHour === null || startHour < 0) return 'Flexible schedule';
  const startStr = formatHourLabel(startHour);
  const totalMinutes = Math.round(startHour * 60 + durationHours * 60);
  const endHour = Math.floor(totalMinutes / 60) % 24;
  const endMin = totalMinutes % 60;
  const endStr = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;
  return `${startStr} – ${endStr} ${BRAND_CONFIG.timezone}`;
}

export function formatDateDisplay(dateStr: string): string {
  if (!dateStr || dateStr === 'Flexible') return 'Flexible Date';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRequiredHours(startHour: number, durationHours: number): number[] {
  const blocksNeeded = Math.max(1, Math.ceil(durationHours));
  const hours: number[] = [];
  for (let i = 0; i < blocksNeeded; i++) {
    hours.push(startHour + i);
  }
  return hours;
}

export function checkSlotFit(
  daySlots: DayAvailability | undefined,
  startHour: number,
  durationHours: number
): { available: boolean; reason?: string } {
  const blocks = getRequiredHours(startHour, durationHours);
  const maxHour = BRAND_CONFIG.operatingHours[BRAND_CONFIG.operatingHours.length - 1];

  for (const hr of blocks) {
    if (hr > maxHour) {
      return {
        available: false,
        reason: `Extends past ${formatHourLabel(maxHour + 1)} closing`,
      };
    }
    const state = daySlots?.[String(hr)] ?? 'available';
    if (state !== 'available') {
      if (hr === startHour) {
        return {
          available: false,
          reason: state === 'blocked' ? 'Blocked' : 'Reserved',
        };
      }
      return {
        available: false,
        reason: `Needs ${durationHours} hr window`,
      };
    }
  }
  return { available: true };
}

export function calculateQuote(params: {
  hours: number;
  selectedServiceIds: string[];
  selectedExtraIds: string[];
  outcall: boolean;
  explicitPackageId: string | null;
}): QuoteSummary {
  const { hours, selectedServiceIds, selectedExtraIds, outcall, explicitPackageId } = params;
  const serviceNames = selectedServiceIds
    .map((id) => SERVICES.find((s) => s.id === id)?.name)
    .filter((v): v is string => Boolean(v));

  const extras = selectedExtraIds
    .map((id) => EXTRAS.find((e) => e.id === id))
    .filter((v): v is SessionExtra => Boolean(v));

  let matchedPackage: SessionPackage | null = explicitPackageId
    ? PACKAGES.find((p) => p.id === explicitPackageId) ?? null
    : null;

  if (!matchedPackage && serviceNames.length > 0) {
    for (const pkg of PACKAGES) {
      const pkgSet = new Set(pkg.services.map((s) => s.toLowerCase()));
      if (serviceNames.every((n) => pkgSet.has(n.toLowerCase()))) {
        if (!matchedPackage || pkg.price < matchedPackage.price) {
          matchedPackage = pkg;
        }
      }
    }
  }

  const lines: QuoteLine[] = [];
  let totalAed = 0;

  if (matchedPackage) {
    if (hours === matchedPackage.defaultHours) {
      totalAed = matchedPackage.price;
      lines.push({
        label: matchedPackage.name,
        detail: `${matchedPackage.defaultHours} hr fixed`,
        amountAed: matchedPackage.price,
      });
    } else if (hours > matchedPackage.defaultHours) {
      const extraHours = Number((hours - matchedPackage.defaultHours).toFixed(1));
      const extensionCost = Math.round(extraHours * BRAND_CONFIG.baseHourly);
      totalAed = matchedPackage.price + extensionCost;
      lines.push({
        label: matchedPackage.name,
        detail: `${matchedPackage.defaultHours} hr package`,
        amountAed: matchedPackage.price,
      });
      lines.push({
        label: 'Extended duration',
        detail: `+${extraHours} hr × ${BRAND_CONFIG.baseHourly.toLocaleString('en-US')}`,
        amountAed: extensionCost,
      });
    } else {
      const scaled = Math.round((matchedPackage.price / matchedPackage.defaultHours) * hours);
      totalAed = scaled;
      lines.push({
        label: matchedPackage.name,
        detail: `${hours} hr adjusted`,
        amountAed: scaled,
      });
    }
  } else {
    const baseCost = Math.round(BRAND_CONFIG.baseHourly * hours);
    totalAed = baseCost;
    lines.push({
      label: serviceNames.length ? 'Custom session' : 'Private session rate',
      detail: `${BRAND_CONFIG.baseHourly.toLocaleString('en-US')} × ${hours} hr`,
      amountAed: baseCost,
    });
  }

  for (const ex of extras) {
    totalAed += ex.price;
    lines.push({
      label: ex.name,
      detail: 'Add-on',
      amountAed: ex.price,
    });
  }

  if (outcall) {
    totalAed += BRAND_CONFIG.outcallFee;
    lines.push({
      label: 'Dubai Outcall',
      detail: 'Private travel',
      amountAed: BRAND_CONFIG.outcallFee,
    });
  }

  const depositRequired = hours > BRAND_CONFIG.depositThresholdHours;

  return {
    totalAed,
    hours,
    matchedPackage,
    serviceNames,
    extras,
    outcall,
    depositRequired,
    depositAed: depositRequired ? BRAND_CONFIG.deposit : 0,
    lines,
  };
}

export function formatHostLabel(host: SessionHost): string {
  switch (host) {
    case 'becky':
      return 'Becky';
    case 'duo':
      return 'Mistress Keysha & Becky (Duo)';
    case 'keysha':
    default:
      return 'Mistress Keysha';
  }
}

export function isValidSessionHost(val: unknown): val is SessionHost {
  return val === 'keysha' || val === 'becky' || val === 'duo';
}

export function resolveBookingHost(params: {
  explicitPackageId?: string | null;
  selectedServiceIds?: string[];
  selectedExtraIds?: string[];
  requestedHost?: SessionHost | null;
}): SessionHost {
  const {
    explicitPackageId = null,
    selectedServiceIds = [],
    selectedExtraIds = [],
    requestedHost = null,
  } = params;

  const hasDuoExtra = selectedExtraIds.includes('duo_becky');
  if (hasDuoExtra) return 'duo';

  const pkg = explicitPackageId ? PACKAGES.find((p) => p.id === explicitPackageId) ?? null : null;
  if (pkg?.host === 'duo') return 'duo';

  const hasKeyshaSvc = selectedServiceIds.some(
    (id) => SERVICES.find((s) => s.id === id)?.host === 'keysha'
  );
  const hasBeckySvc = selectedServiceIds.some(
    (id) => SERVICES.find((s) => s.id === id)?.host === 'becky'
  );

  if (hasKeyshaSvc && hasBeckySvc) return 'duo';
  if (pkg) {
    if (pkg.host === 'keysha' && hasBeckySvc) return 'duo';
    if (pkg.host === 'becky' && hasKeyshaSvc) return 'duo';
    return pkg.host;
  }
  if (hasBeckySvc) return 'becky';
  if (hasKeyshaSvc) return 'keysha';
  if (requestedHost && isValidSessionHost(requestedHost)) return requestedHost;
  return 'keysha';
}

export function encodeStoredPackageId(params: {
  packageId: string | null;
  host: SessionHost;
  recordType: BookingRecordType;
}): string {
  const { packageId, host, recordType } = params;
  if (recordType === 'enquiry') {
    return `enquiry:${host}`;
  }
  if (packageId && PACKAGES.some((p) => p.id === packageId)) {
    return packageId;
  }
  return `custom:${host}`;
}

export function parseStoredBookingMeta(params: {
  rawHost?: unknown;
  rawRecordType?: unknown;
  packageId?: string | null;
  packageName?: string;
  services?: string[];
  extras?: string[];
}): { host: SessionHost; recordType: BookingRecordType; packageId: string | null } {
  const rawPkgId = typeof params.packageId === 'string' ? params.packageId.trim() : '';

  let recordType: BookingRecordType =
    params.rawRecordType === 'enquiry' ||
    rawPkgId.startsWith('enquiry:') ||
    params.packageName === 'General Enquiry'
      ? 'enquiry'
      : 'booking';

  let cleanPackageId: string | null = rawPkgId || null;
  let hostFromPkg: SessionHost | null = null;

  if (rawPkgId.startsWith('enquiry:')) {
    const suffix = rawPkgId.slice('enquiry:'.length);
    if (isValidSessionHost(suffix)) hostFromPkg = suffix;
    cleanPackageId = null;
    recordType = 'enquiry';
  } else if (rawPkgId.startsWith('custom:')) {
    const suffix = rawPkgId.slice('custom:'.length);
    if (isValidSessionHost(suffix)) hostFromPkg = suffix;
    cleanPackageId = null;
  }

  if (isValidSessionHost(params.rawHost)) {
    return { host: params.rawHost, recordType, packageId: cleanPackageId };
  }

  const extrasLower = (params.extras ?? []).map((e) => e.toLowerCase());
  const hasDuoExtra = extrasLower.some((e) => e.includes('duo') && e.includes('becky'));
  if (hasDuoExtra) {
    return { host: 'duo', recordType, packageId: cleanPackageId };
  }

  if (hostFromPkg) {
    return { host: hostFromPkg, recordType, packageId: cleanPackageId };
  }

  const matchedPkg = cleanPackageId ? PACKAGES.find((p) => p.id === cleanPackageId) : null;
  if (matchedPkg) {
    return { host: matchedPkg.host, recordType, packageId: cleanPackageId };
  }

  const serviceIds = (params.services ?? [])
    .map((name) => SERVICES.find((s) => s.name.toLowerCase() === name.toLowerCase())?.id)
    .filter((id): id is string => Boolean(id));

  return {
    host: resolveBookingHost({ selectedServiceIds: serviceIds }),
    recordType,
    packageId: cleanPackageId,
  };
}

export function buildWhatsAppSummary(booking: BookingRequest): string {
  const isEnquiry = booking.recordType === 'enquiry';
  const slotLine =
    booking.slotDate === 'Flexible' || booking.slotStartHour === null || booking.slotStartHour < 0
      ? 'Date & Time: Flexible schedule'
      : `Date & Time: ${formatDateDisplay(booking.slotDate)} · ${formatTimeRange(
          booking.slotStartHour,
          booking.hours
        )}`;

  const parts = [
    isEnquiry ? `House of Keysha — Private Enquiry` : `House of Keysha — Booking Request`,
    `Reference: ${booking.ref}`,
    `Host: ${formatHostLabel(booking.host)}`,
    `Client: ${booking.name} (${booking.phone})`,
    isEnquiry
      ? `Type: General Enquiry`
      : `Session: ${booking.packageName} (${booking.hours} hr)`,
    isEnquiry ? null : slotLine,
    booking.services.length ? `Services: ${booking.services.join(', ')}` : null,
    booking.extras.length ? `Extras: ${booking.extras.join(', ')}` : null,
    isEnquiry
      ? null
      : booking.outcall
        ? `Location: Dubai Outcall (+${BRAND_CONFIG.outcallFee} AED)`
        : 'Location: Private Incall Suite (Dubai)',
    isEnquiry ? null : `Total: ${booking.totalAed.toLocaleString('en-US')} AED`,
    booking.note ? `Notes: ${booking.note}` : null,
    '',
    isEnquiry
      ? 'Please share your preferred dates or questions and our concierge will reply privately.'
      : booking.hours > BRAND_CONFIG.depositThresholdHours
        ? `Reply CONFIRM to lock this slot. A ${BRAND_CONFIG.deposit} AED deposit confirms sessions over 1 hour.`
        : 'Reply CONFIRM to finalize your private booking.',
  ];

  return parts.filter((line): line is string => line !== null).join('\n');
}

export function buildWhatsAppUrl(whatsappNumber: string, message: string): string {
  const cleanNumber = whatsappNumber.replace(/\D/g, '');
  if (cleanNumber) {
    return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(message)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function getDubaiNow(now: Date = new Date()): { dateKey: string; hour: number } {
  // Gulf Standard Time (Dubai) is UTC+4 year-round (no daylight saving time)
  const dubaiMs = now.getTime() + 4 * 60 * 60 * 1000;
  const dubai = new Date(dubaiMs);
  const y = dubai.getUTCFullYear();
  const m = String(dubai.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dubai.getUTCDate()).padStart(2, '0');
  return {
    dateKey: `${y}-${m}-${d}`,
    hour: dubai.getUTCHours(),
  };
}

export function formatHostRoleLabel(host: SessionHost): string {
  switch (host) {
    case 'becky':
      return 'Becky · Solo Session';
    case 'duo':
      return 'Mistress Keysha & Becky (Duo)';
    case 'keysha':
    default:
      return 'Mistress Keysha · Solo Session';
  }
}

export type StaffReplyTemplateKey = 'Confirm' | 'Deposit' | 'Upsell' | 'Cancel' | 'Enquiry';

export const STAFF_BOOKING_TEMPLATE_KEYS: StaffReplyTemplateKey[] = [
  'Confirm',
  'Deposit',
  'Upsell',
  'Cancel',
];

export const STAFF_ENQUIRY_TEMPLATE_KEYS: StaffReplyTemplateKey[] = ['Enquiry', 'Cancel'];

export function buildStaffReplyTemplate(
  key: StaffReplyTemplateKey,
  booking: BookingRequest
): string {
  const hostName = formatHostLabel(booking.host);
  const isEnquiry = booking.recordType === 'enquiry';

  if (key === 'Enquiry' || (isEnquiry && key !== 'Cancel')) {
    return `Hi ${booking.name} — thank you for your private enquiry (${booking.ref}) for ${hostName}.\n\nPlease share your preferred Dubai dates, session duration, and whether you prefer our private incall suite or outcall (+${BRAND_CONFIG.outcallFee} AED), and we will confirm live availability.\n\n— House of Keysha`;
  }

  if (key === 'Cancel') {
    return isEnquiry
      ? `Hi ${booking.name}, thank you for reaching out (${booking.ref}). Unfortunately ${hostName} cannot accommodate that request at this time. Feel free to message us with alternate Dubai dates.\n\n— House of Keysha`
      : `Hi ${booking.name}, I cannot accommodate ${booking.ref} (${hostName}) for that exact window. If you are flexible, check the open slots on the calendar or send two alternate times.\n\n— House of Keysha`;
  }

  const when =
    booking.slotDate === 'Flexible'
      ? 'Flexible schedule'
      : `${formatDateDisplay(booking.slotDate)} · ${formatTimeRange(
          booking.slotStartHour,
          booking.hours
        )}`;

  if (key === 'Confirm') {
    return `Hi ${booking.name} — your booking ${booking.ref} with ${hostName} is confirmed.\n\n${booking.packageName} (${booking.hours} hr) · ${booking.totalAed.toLocaleString(
      'en-US'
    )} AED\n${when}\n\n${
      booking.hours > BRAND_CONFIG.depositThresholdHours
        ? `A ${BRAND_CONFIG.deposit} AED deposit locks this slot on our calendar.\n\n`
        : ''
    }— House of Keysha`;
  }

  if (key === 'Deposit') {
    return `Hi ${booking.name}, thank you for your request (${booking.ref}) with ${hostName}.\n\nTo lock your ${
      booking.hours
    } hr slot, a ${BRAND_CONFIG.deposit} AED deposit is required. Your fixed total is ${booking.totalAed.toLocaleString(
      'en-US'
    )} AED.\n\n— House of Keysha`;
  }

  // Upsell
  return `Hi ${booking.name} — I have your request ${booking.ref} with ${hostName} at ${booking.totalAed.toLocaleString(
    'en-US'
  )} AED.\n\nExtending by an additional hour gives us unhurried pacing and brings the total to ${(
    booking.totalAed + BRAND_CONFIG.baseHourly
  ).toLocaleString('en-US')} AED. Let me know if you prefer the extended window.\n\n— House of Keysha`;
}

export function generateBookingReference(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'HOK-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}
