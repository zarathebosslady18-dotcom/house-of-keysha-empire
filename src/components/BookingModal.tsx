import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Calendar, Check, Copy, ExternalLink, X } from 'lucide-react';
import {
  BookingRecordType,
  BookingRequest,
  CurrencyCode,
  DayAvailability,
  QuoteSummary,
  SessionHost,
  buildWhatsAppSummary,
  buildWhatsAppUrl,
  formatDateDisplay,
  formatHostLabel,
  formatMoney,
  formatTimeRange,
} from '../shared/catalog';
import { createBookingOnServer, validateBookingOnServer } from '../lib/api';
import { createBookingInFirestore } from '../lib/firestoreBookings';
import { BookingCalendar } from './BookingCalendar';
import type { PolicyKey } from './LegalPolicies';

interface BookingModalProps {
  open: boolean;
  onClose: () => void;
  quote: QuoteSummary;
  activeHost: SessionHost;
  explicitPackageId: string | null;
  selectedServiceIds: string[];
  selectedExtraIds: string[];
  currency: CurrencyCode;
  whatsappNumber: string;
  viewMonth: string;
  onChangeMonth: (nextMonth: string) => void;
  availabilityDays: Record<string, DayAvailability>;
  loadingAvailability: boolean;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  selectedHour: number | null;
  onSelectSlot: (dateKey: string, hour: number | null) => void;
  isFlexible: boolean;
  onToggleFlexible: (flex: boolean) => void;
  onBookingCreated: (booking: BookingRequest) => void;
  onOpenPolicy: (policy: PolicyKey) => void;
  onToast: (message: string, isError?: boolean) => void;
}

export function BookingModal({
  open,
  onClose,
  quote,
  activeHost,
  explicitPackageId,
  selectedServiceIds,
  selectedExtraIds,
  currency,
  whatsappNumber,
  viewMonth,
  onChangeMonth,
  availabilityDays,
  loadingAvailability,
  selectedDate,
  onSelectDate,
  selectedHour,
  onSelectSlot,
  isFlexible,
  onToggleFlexible,
  onBookingCreated,
  onOpenPolicy,
  onToast,
}: BookingModalProps) {
  const [recordType, setRecordType] = useState<BookingRecordType>('booking');
  const [enquiryHost, setEnquiryHost] = useState<SessionHost>(activeHost);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [showInlineCalendar, setShowInlineCalendar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRequest | null>(null);
  const [copied, setCopied] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (open) {
      setEnquiryHost(activeHost);
    }
  }, [open, activeHost]);

  const handleClose = () => {
    setConfirmedBooking(null);
    setErrorMsg(null);
    setShowInlineCalendar(false);
    setCopied(false);
    setRecordType('booking');
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const isEnquiry = recordType === 'enquiry';
  const effectiveHost: SessionHost = isEnquiry ? enquiryHost : activeHost;
  const needsSlotChoice = !isEnquiry && !isFlexible && selectedHour === null;
  const packageTitle = isEnquiry
    ? 'General Private Enquiry'
    : quote.matchedPackage
      ? quote.matchedPackage.name
      : 'Custom Session';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setErrorMsg(null);

    if (!name.trim() || !phone.trim()) {
      setErrorMsg('Please enter your name or handle and your WhatsApp number.');
      return;
    }

    if (isEnquiry && note.trim().length < 10) {
      setErrorMsg('Please include at least 10 characters describing your enquiry or preferred dates.');
      return;
    }

    if (needsSlotChoice) {
      setShowInlineCalendar(true);
      setErrorMsg('Select an open time slot on the calendar below, or switch to Flexible Time.');
      return;
    }

    if (!consentAccepted) {
      setErrorMsg('Please confirm that you are 18+ and agree to our deposit, cancellation, and consent policies.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const requestPayload = isEnquiry
        ? {
            recordType: 'enquiry' as const,
            host: effectiveHost,
            name: name.trim(),
            phone: phone.trim(),
            note: note.trim(),
            slotDate: 'Flexible',
            slotStartHour: null,
            hours: 1,
            explicitPackageId: null,
            selectedServiceIds: [],
            selectedExtraIds: [],
            outcall: false,
            expectedTotalAed: 0,
            consentAccepted,
          }
        : {
            recordType: 'booking' as const,
            host: effectiveHost,
            name: name.trim(),
            phone: phone.trim(),
            note: note.trim(),
            slotDate: isFlexible ? 'Flexible' : selectedDate,
            slotStartHour: isFlexible ? null : selectedHour,
            hours: quote.hours,
            explicitPackageId,
            selectedServiceIds,
            selectedExtraIds,
            outcall: quote.outcall,
            expectedTotalAed: quote.totalAed,
            consentAccepted,
          };

      // 1. Prefer authoritative server-side transactional creation (POST /api/bookings)
      let booking: BookingRequest;
      const serverAttempt = await createBookingOnServer(requestPayload);
      if (serverAttempt.created) {
        booking = serverAttempt.booking;
      } else {
        // 2. Fallback on Starter Tier staging workspace where Firebase Admin IAM is unavailable:
        //    server validation + in-flight slot lock followed by atomic Firestore writeBatch
        const validated = await validateBookingOnServer(requestPayload);
        booking = await createBookingInFirestore(validated.sanitized);
      }

      setConfirmedBooking(booking);
      setName('');
      setPhone('');
      setNote('');
      setConsentAccepted(false);
      onBookingCreated(booking);
      onToast(
        booking.recordType === 'enquiry'
          ? `Private enquiry ${booking.ref} sent.`
          : `Booking ${booking.ref} reserved.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit booking request.';
      setErrorMsg(msg);
      onToast(msg, true);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const summaryText = confirmedBooking ? buildWhatsAppSummary(confirmedBooking) : '';
  const waHref = confirmedBooking ? buildWhatsAppUrl(whatsappNumber, summaryText) : '#';

  const handleCopySummary = async () => {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      onToast('Booking summary copied.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Copy failed. You can select the text manually.', true);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Session booking request"
      onClick={handleClose}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#050509]/88 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto w-full max-w-xl rounded-xl border border-[#232331] bg-[#111118] p-5 sm:p-8"
      >
        {!confirmedBooking ? (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-[#232331] pb-4">
              <div>
                <p className="text-xs font-medium tracking-[0.16em] text-[#f07eb0]">
                  {isEnquiry
                    ? `Private Enquiry · ${formatHostLabel(effectiveHost)}`
                    : `Private Request · ${quote.hours} hr · ${formatHostLabel(effectiveHost)}`}
                </p>
                <h2 className="mt-1 font-display text-3xl font-semibold text-[#f4f1fa]">
                  {packageTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close modal"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#232331] text-[#928ea3] transition-colors hover:border-[#e8b84b] hover:text-[#ece9f2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Unified Mode Toggle: Reserve Session vs General Enquiry */}
            <div
              role="group"
              aria-label="Request type"
              className="mt-4 grid grid-cols-2 gap-1 rounded-md border border-[#232331] bg-[#0d0d14] p-1"
            >
              <button
                type="button"
                onClick={() => {
                  setRecordType('booking');
                  setErrorMsg(null);
                }}
                className={`min-h-[36px] rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  !isEnquiry
                    ? 'bg-[#e8b84b] font-semibold text-[#09090d]'
                    : 'text-[#928ea3] hover:text-[#ece9f2]'
                }`}
              >
                Reserve Session
              </button>
              <button
                type="button"
                onClick={() => {
                  setEnquiryHost(activeHost);
                  setRecordType('enquiry');
                  setErrorMsg(null);
                }}
                className={`min-h-[36px] rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  isEnquiry
                    ? 'bg-[#f07eb0] font-semibold text-[#09090d]'
                    : 'text-[#928ea3] hover:text-[#ece9f2]'
                }`}
              >
                General Enquiry
              </button>
            </div>

            {isEnquiry ? (
              <div className="mt-4 rounded-lg border border-[#232331] bg-[#0d0d14] p-4">
                <p className="text-xs font-medium text-[#c8c4d6]">Who is your enquiry for?</p>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'keysha', label: 'Mistress Keysha' },
                      { id: 'becky', label: 'Becky' },
                      { id: 'duo', label: 'Keysha & Becky' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEnquiryHost(opt.id)}
                      className={`min-h-[38px] rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        enquiryHost === opt.id
                          ? opt.id === 'becky'
                            ? 'border-[#f07eb0] bg-[#f07eb0]/15 text-[#f7b3d1]'
                            : 'border-[#e8b84b] bg-[#e8b84b]/15 text-[#f5d47a]'
                          : 'border-[#232331] text-[#928ea3] hover:text-[#ece9f2]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2.5 text-[11px] text-[#928ea3]">
                  Enquiries do not lock a calendar slot or require a deposit.
                </p>
              </div>
            ) : (
              /* Selected Slot Summary + Optional Inline Picker */
              <div className="mt-5 rounded-lg border border-[#232331] bg-[#0d0d14] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-sm">
                    <Calendar className="h-4 w-4 shrink-0 text-[#e8b84b]" />
                    <div>
                      <span className="block text-xs text-[#928ea3]">Selected appointment</span>
                      <span className="font-mono tabular-nums font-medium text-[#ece9f2]">
                        {isFlexible
                          ? 'Flexible Schedule (Coordinate via WhatsApp)'
                          : selectedHour !== null
                            ? `${formatDateDisplay(selectedDate)} · ${formatTimeRange(
                                selectedHour,
                                quote.hours
                              )}`
                            : 'No time slot chosen yet'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInlineCalendar((prev) => !prev)}
                    className="min-h-[36px] rounded-md border border-[#232331] px-3 py-1.5 text-xs font-medium text-[#e8b84b] transition-colors hover:border-[#e8b84b]"
                  >
                    {showInlineCalendar ? 'Hide Calendar' : needsSlotChoice ? 'Choose Slot' : 'Change Slot'}
                  </button>
                </div>

                {(showInlineCalendar || needsSlotChoice) && (
                  <div className="mt-4 border-t border-[#232331] pt-4">
                    <BookingCalendar
                      mode="client"
                      compact
                      viewMonth={viewMonth}
                      onChangeMonth={onChangeMonth}
                      availabilityDays={availabilityDays}
                      loading={loadingAvailability}
                      selectedDate={selectedDate}
                      onSelectDate={onSelectDate}
                      selectedHour={selectedHour}
                      onSelectSlot={(d, hr) => {
                        onSelectSlot(d, hr);
                        setErrorMsg(null);
                      }}
                      durationHours={quote.hours}
                      isFlexible={isFlexible}
                      onToggleFlexible={(flex) => {
                        onToggleFlexible(flex);
                        setErrorMsg(null);
                      }}
                    />
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between border-t border-[#232331] pt-3 text-xs">
                  <span className="text-[#928ea3]">
                    {quote.outcall ? 'Outcall (+200 AED included)' : 'Private Incall Suite · Dubai'}
                  </span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-[#e8b84b]">
                    {formatMoney(quote.totalAed, currency)}
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="booking-name"
                  className="mb-1.5 block text-xs font-medium text-[#928ea3]"
                >
                  Your name or private handle
                </label>
                <input
                  id="booking-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name or alias"
                  className="min-h-[44px] w-full rounded-md border border-[#232331] bg-[#0d0d14] px-3.5 py-2.5 text-sm text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="booking-phone"
                  className="mb-1.5 block text-xs font-medium text-[#928ea3]"
                >
                  WhatsApp number
                </label>
                <input
                  id="booking-phone"
                  type="tel"
                  required
                  minLength={6}
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+971 50 ..."
                  className="min-h-[44px] w-full rounded-md border border-[#232331] bg-[#0d0d14] px-3.5 py-2.5 font-mono text-sm text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="booking-note"
                  className="mb-1.5 block text-xs font-medium text-[#928ea3]"
                >
                  {isEnquiry
                    ? 'Your enquiry details, preferred dates, or custom request (required)'
                    : 'Limits, specific requests, or first-time note (optional)'}
                </label>
                <textarea
                  id="booking-note"
                  rows={3}
                  required={isEnquiry}
                  minLength={isEnquiry ? 10 : undefined}
                  maxLength={600}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    isEnquiry
                      ? 'Tell us what you are interested in, travel dates, or questions for Mistress Keysha or Becky...'
                      : 'Share any boundaries, outfit notes, or hotel area for outcall...'
                  }
                  className="w-full rounded-md border border-[#232331] bg-[#0d0d14] px-3.5 py-2.5 text-sm text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                />
              </div>

              {/* Explicit Consent & Policy Agreement */}
              <label className="flex cursor-pointer items-start gap-3 rounded-md border border-[#232331] bg-[#0d0d14] p-3 text-xs leading-relaxed text-[#a8a3b8]">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#e8b84b]"
                />
                <span>
                  I confirm I am 18+ and accept the{' '}
                  <button
                    type="button"
                    onClick={() => onOpenPolicy('deposit')}
                    className="text-[#e8b84b] underline underline-offset-2"
                  >
                    Deposit
                  </button>
                  ,{' '}
                  <button
                    type="button"
                    onClick={() => onOpenPolicy('cancellation')}
                    className="text-[#e8b84b] underline underline-offset-2"
                  >
                    Cancellation
                  </button>
                  ,{' '}
                  <button
                    type="button"
                    onClick={() => onOpenPolicy('consent')}
                    className="text-[#f07eb0] underline underline-offset-2"
                  >
                    Consent &amp; Safety
                  </button>
                  , and{' '}
                  <button
                    type="button"
                    onClick={() => onOpenPolicy('privacy')}
                    className="text-[#e8b84b] underline underline-offset-2"
                  >
                    Privacy
                  </button>{' '}
                  policies.
                </span>
              </label>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-md border border-[#e05561]/45 bg-[#e05561]/10 px-3.5 py-2.5 text-xs text-[#f4a5ad]"
                >
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="min-h-[44px] flex-1 rounded-md border border-[#232331] px-4 py-2.5 text-sm font-medium text-[#c8c4d6] transition-colors hover:border-[#39394f] hover:text-[#ece9f2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] flex-[1.7] rounded-md bg-[#e8b84b] px-5 py-2.5 text-sm font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a] disabled:opacity-50"
                >
                  {submitting
                    ? isEnquiry
                      ? 'Submitting Enquiry...'
                      : 'Validating & Reserving...'
                    : isEnquiry
                      ? 'Submit Private Enquiry'
                      : 'Confirm Booking Request'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#4ec98a]/40 bg-[#4ec98a]/12 text-[#4ec98a]">
                <Check className="h-5 w-5" />
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close confirmation"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#232331] text-[#928ea3] hover:text-[#ece9f2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h2 className="mt-4 font-display text-3xl font-semibold text-[#f4f1fa]">
              {confirmedBooking.recordType === 'enquiry'
                ? 'Private Enquiry Received'
                : 'Slot Held · Request Received'}
            </h2>
            <p className="mt-1.5 text-sm text-[#928ea3]">
              {confirmedBooking.recordType === 'enquiry'
                ? 'Your private enquiry has been saved for our team. Continue on WhatsApp with your reference for the fastest reply.'
                : 'Your request is saved privately and your calendar slot is held pending confirmation. Send your pre-filled reference message on WhatsApp to finalize.'}
            </p>

            <div className="my-5 rounded-lg border border-dashed border-[#e8b84b]/50 bg-[#0d0d14] p-5 text-center">
              <div className="font-mono tabular-nums text-3xl font-semibold tracking-[0.2em] text-[#e8b84b]">
                {confirmedBooking.ref}
              </div>
              <div className="mt-1.5 text-xs text-[#928ea3]">
                {formatHostLabel(confirmedBooking.host)} ·{' '}
                {confirmedBooking.recordType === 'enquiry'
                  ? 'General Enquiry'
                  : confirmedBooking.slotDate === 'Flexible'
                    ? 'Flexible Schedule'
                    : `${formatDateDisplay(confirmedBooking.slotDate)} · ${formatTimeRange(
                        confirmedBooking.slotStartHour,
                        confirmedBooking.hours
                      )}`}
              </div>
            </div>

            <textarea
              readOnly
              rows={8}
              value={summaryText}
              aria-label="Booking summary text"
              className="w-full rounded-md border border-[#232331] bg-[#0d0d14] p-3.5 font-mono text-xs leading-relaxed text-[#d7d3e3] focus:outline-none"
            />

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md border border-[#232331] px-4 py-2.5 text-sm font-medium text-[#ece9f2] transition-colors hover:border-[#e8b84b]"
              >
                {copied ? <Check className="h-4 w-4 text-[#4ec98a]" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy Summary'}
              </button>
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] flex-[1.4] items-center justify-center gap-2 rounded-md bg-[#e8b84b] px-5 py-2.5 text-sm font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a]"
              >
                Send on WhatsApp
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="mt-3 min-h-[40px] w-full rounded-md border border-[#232331] py-2.5 text-xs font-medium text-[#928ea3] transition-colors hover:text-[#ece9f2]"
            >
              Return to Booking Studio
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
