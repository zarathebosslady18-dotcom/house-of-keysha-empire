import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Copy,
  Download,
  ExternalLink,
  Inbox,
  Save,
  Search,
  Settings,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  BOOKING_STATUSES,
  BRAND_CONFIG,
  BookingRecordType,
  BookingRequest,
  BookingStatus,
  CurrencyCode,
  DayAvailability,
  PublicSettings,
  STAFF_BOOKING_TEMPLATE_KEYS,
  STAFF_ENQUIRY_TEMPLATE_KEYS,
  SessionHost,
  StaffMember,
  buildStaffReplyTemplate,
  buildWhatsAppUrl,
  formatDateDisplay,
  formatHostLabel,
  formatMoney,
  formatTimeRange,
  toDateKey,
} from '../shared/catalog';
import { downloadProjectArchive, generateStaffAiReply } from '../lib/api';
import {
  addStaffMemberFirestore,
  deleteStaffBookingFirestore,
  listStaffMembersFirestore,
  removeStaffMemberFirestore,
  savePublicSettingsFirestore,
  toggleStaffBlockFirestore,
  updateStaffBookingFirestore,
} from '../lib/firestoreBookings';
import { BookingCalendar } from './BookingCalendar';

interface StaffConsoleProps {
  user: User;
  isAdmin: boolean;
  bookings: BookingRequest[];
  loading: boolean;
  currency: CurrencyCode;
  settings: PublicSettings;
  onSettingsUpdated: (next: PublicSettings) => void;
  viewMonth: string;
  onChangeMonth: (nextMonth: string) => void;
  availabilityDays: Record<string, DayAvailability>;
  loadingAvailability: boolean;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  onRefreshAvailability: () => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

type SortKey = 'newest' | 'oldest' | 'upcoming' | 'highest' | 'lowest';

const STATUS_STYLE: Record<BookingStatus, { label: string; colorClass: string }> = {
  new: { label: 'New', colorClass: 'text-[#e8b84b]' },
  pending: { label: 'Pending', colorClass: 'text-[#f07eb0]' },
  confirmed: { label: 'Confirmed', colorClass: 'text-[#4ec98a]' },
  completed: { label: 'Completed', colorClass: 'text-[#b6a6e6]' },
  cancelled: { label: 'Cancelled', colorClass: 'text-[#e05561]' },
};

const HOST_STYLE: Record<SessionHost, { shortLabel: string; badgeClass: string }> = {
  keysha: {
    shortLabel: 'Keysha',
    badgeClass: 'border-[#e8b84b]/40 bg-[#e8b84b]/10 text-[#f5d47a]',
  },
  becky: {
    shortLabel: 'Becky',
    badgeClass: 'border-[#f07eb0]/45 bg-[#f07eb0]/12 text-[#f7b3d1]',
  },
  duo: {
    shortLabel: 'Duo',
    badgeClass: 'border-[#e8b84b]/45 bg-[#201725] text-[#f5d47a]',
  },
};

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  // Neutralize spreadsheet formula prefixes
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function StaffConsole({
  user,
  isAdmin,
  bookings,
  loading,
  currency,
  settings,
  onSettingsUpdated,
  viewMonth,
  onChangeMonth,
  availabilityDays,
  loadingAvailability,
  selectedDate,
  onSelectDate,
  onRefreshAvailability,
  onToast,
}: StaffConsoleProps) {
  const [subTab, setSubTab] = useState<'inbox' | 'calendar' | 'settings'>('inbox');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [hostFilter, setHostFilter] = useState<'all' | SessionHost>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | BookingRecordType>('all');
  const [depositFilter, setDepositFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [locationFilter, setLocationFilter] = useState<'all' | 'incall' | 'outcall'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedRef, setSelectedRef] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [draftingAi, setDraftingAi] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmDeleteRef, setConfirmDeleteRef] = useState<string | null>(null);
  const [busyBlockKey, setBusyBlockKey] = useState<string | null>(null);

  // Settings tab state
  const [waNumberInput, setWaNumberInput] = useState(settings.whatsappNumber);
  const [bizLabelInput, setBizLabelInput] = useState(settings.businessLabel);
  const [savingSettings, setSavingSettings] = useState(false);

  // Admin staff roster state
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [newStaffUid, setNewStaffUid] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'staff' | 'admin'>('staff');
  const [loadingStaffList, setLoadingStaffList] = useState(false);
  const [downloadingArchive, setDownloadingArchive] = useState(false);

  useEffect(() => {
    setWaNumberInput(settings.whatsappNumber);
    setBizLabelInput(settings.businessLabel);
  }, [settings]);

  useEffect(() => {
    if (subTab === 'settings' && isAdmin) {
      setLoadingStaffList(true);
      listStaffMembersFirestore()
        .then(setStaffList)
        .catch(() => {
          // ignore if empty
        })
        .finally(() => setLoadingStaffList(false));
    }
  }, [subTab, isAdmin]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (hostFilter !== 'all' && b.host !== hostFilter) return false;
      if (typeFilter !== 'all' && b.recordType !== typeFilter) return false;
      if (depositFilter === 'paid' && !b.depositPaid) return false;
      if (depositFilter === 'unpaid' && b.depositPaid) return false;
      if (locationFilter === 'outcall' && !b.outcall) return false;
      if (locationFilter === 'incall' && b.outcall) return false;
      if (!q) return true;
      return (
        b.ref.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.host.toLowerCase().includes(q) ||
        b.recordType.toLowerCase().includes(q) ||
        b.packageName.toLowerCase().includes(q) ||
        b.services.some((s) => s.toLowerCase().includes(q)) ||
        b.note.toLowerCase().includes(q) ||
        b.staffNotes.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return a.createdAt.localeCompare(b.createdAt);
        case 'upcoming': {
          const aKey = a.slotDate === 'Flexible' ? '9999-99-99' : `${a.slotDate}_${String(a.slotStartHour ?? 0).padStart(2, '0')}`;
          const bKey = b.slotDate === 'Flexible' ? '9999-99-99' : `${b.slotDate}_${String(b.slotStartHour ?? 0).padStart(2, '0')}`;
          return aKey.localeCompare(bKey);
        }
        case 'highest':
          return b.totalAed - a.totalAed;
        case 'lowest':
          return a.totalAed - b.totalAed;
        case 'newest':
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });
  }, [bookings, statusFilter, hostFilter, typeFilter, depositFilter, locationFilter, sortBy, searchQuery]);

  const selectedBooking = useMemo(
    () =>
      filteredBookings.find((b) => b.ref === selectedRef) ??
      bookings.find((b) => b.ref === selectedRef) ??
      filteredBookings[0] ??
      null,
    [filteredBookings, bookings, selectedRef]
  );

  useEffect(() => {
    setNotesDraft(selectedBooking?.staffNotes ?? '');
    setConfirmDeleteRef(null);
  }, [selectedBooking?.ref, selectedBooking?.staffNotes]);

  const metrics = useMemo(() => {
    const active = bookings.filter((b) => b.status === 'new' || b.status === 'pending');
    const confirmed = bookings.filter((b) => b.status === 'confirmed' || b.status === 'completed');
    const confirmedValue = confirmed.reduce((sum, b) => sum + b.totalAed, 0);
    const depositsCollected = bookings.filter((b) => b.depositPaid).length;
    return {
      total: bookings.length,
      activeCount: active.length,
      confirmedCount: confirmed.length,
      confirmedValue,
      depositsCollected,
    };
  }, [bookings]);

  const handleStatusChange = async (booking: BookingRequest, nextStatus: BookingStatus) => {
    setBusyAction(`${booking.ref}-status`);
    try {
      await updateStaffBookingFirestore(booking, { status: nextStatus });
      await onRefreshAvailability();
      onToast(
        nextStatus === 'cancelled'
          ? `${booking.ref} cancelled and calendar slot released.`
          : `${booking.ref} updated to ${STATUS_STYLE[nextStatus].label}.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update booking status.', true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleDeposit = async (booking: BookingRequest) => {
    setBusyAction(`${booking.ref}-deposit`);
    try {
      await updateStaffBookingFirestore(booking, { depositPaid: !booking.depositPaid });
      onToast(
        !booking.depositPaid
          ? `Deposit marked paid for ${booking.ref}.`
          : `Deposit cleared for ${booking.ref}.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update deposit state.', true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedBooking) return;
    setBusyAction(`${selectedBooking.ref}-notes`);
    try {
      await updateStaffBookingFirestore(selectedBooking, { staffNotes: notesDraft.trim() });
      onToast(`Internal notes saved for ${selectedBooking.ref}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save notes.', true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteBooking = async (booking: BookingRequest) => {
    setBusyAction(`${booking.ref}-delete`);
    try {
      await deleteStaffBookingFirestore(booking);
      await onRefreshAvailability();
      setConfirmDeleteRef(null);
      setSelectedRef(null);
      onToast(`Booking ${booking.ref} deleted and slots released.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete booking.', true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCsv = () => {
    if (filteredBookings.length === 0) {
      onToast('No bookings in current view to export.', true);
      return;
    }
    const headers = [
      'Reference',
      'Type',
      'Host',
      'Status',
      'Created At',
      'Client Name',
      'WhatsApp Phone',
      'Session',
      'Duration (hr)',
      'Date',
      'Time Window',
      'Location',
      'Total (AED)',
      'Deposit Paid',
      'Services',
      'Extras',
      'Client Note',
      'Staff Notes',
    ];
    const rows = filteredBookings.map((b) => [
      b.ref,
      b.recordType === 'enquiry' ? 'Enquiry' : 'Booking',
      formatHostLabel(b.host),
      b.status,
      b.createdAt,
      b.name,
      b.phone,
      b.packageName,
      b.recordType === 'enquiry' ? '' : b.hours,
      b.slotDate,
      b.slotDate === 'Flexible' ? 'Flexible' : formatTimeRange(b.slotStartHour, b.hours),
      b.recordType === 'enquiry' ? 'N/A' : b.outcall ? 'Outcall' : 'Incall',
      b.totalAed,
      b.depositPaid ? 'Yes' : 'No',
      b.services.join('; '),
      b.extras.join('; '),
      b.note,
      b.staffNotes,
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(sanitizeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `house-of-keysha-bookings-${toDateKey(new Date())}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast(`Exported ${filteredBookings.length} booking(s) to CSV.`);
  };

  const handleAiReply = async (intent: string) => {
    if (!selectedBooking) return;
    setDraftingAi(true);
    try {
      const idToken = await user.getIdToken();
      const { reply } = await generateStaffAiReply(selectedBooking, intent, idToken);
      setReplyDraft(reply);
      onToast('Tailored reply drafted with Gemini.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to generate AI reply.', true);
    } finally {
      setDraftingAi(false);
    }
  };

  const handleCopyDraft = async () => {
    if (!replyDraft.trim()) {
      onToast('Nothing to copy yet.', true);
      return;
    }
    try {
      await navigator.clipboard.writeText(replyDraft);
      onToast('Reply copied to clipboard.');
    } catch {
      onToast('Unable to access clipboard.', true);
    }
  };

  const handleToggleBlock = async (dateKey: string, hour: number | 'ALL') => {
    const key = `${dateKey}-${hour}`;
    setBusyBlockKey(key);
    try {
      await toggleStaffBlockFirestore(dateKey, hour, availabilityDays[dateKey]);
      await onRefreshAvailability();
      onToast(
        hour === 'ALL'
          ? `Updated full-day availability for ${formatDateDisplay(dateKey)}.`
          : `Updated ${String(hour).padStart(2, '0')}:00 slot on ${formatDateDisplay(dateKey)}.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update calendar block.', true);
    } finally {
      setBusyBlockKey(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedDigits = waNumberInput.replace(/\D/g, '');
    if (cleanedDigits.length < 7 || cleanedDigits.length > 20) {
      onToast('Enter a valid international WhatsApp Business number (7–20 digits, e.g. 971501234567).', true);
      return;
    }
    setSavingSettings(true);
    try {
      await savePublicSettingsFirestore(cleanedDigits, bizLabelInput.trim() || BRAND_CONFIG.brand);
      onSettingsUpdated({
        whatsappNumber: cleanedDigits,
        businessLabel: bizLabelInput.trim() || BRAND_CONFIG.brand,
      });
      onToast('WhatsApp Business settings saved to Firestore.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save settings.', true);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!newStaffUid.trim() || !newStaffEmail.trim()) {
      onToast('Both Firebase UID and verified email are required.', true);
      return;
    }
    try {
      await addStaffMemberFirestore(newStaffUid, newStaffEmail, newStaffRole);
      setNewStaffUid('');
      setNewStaffEmail('');
      const updated = await listStaffMembersFirestore();
      setStaffList(updated);
      onToast('Staff access granted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add staff member.', true);
    }
  };

  const handleRemoveStaff = async (uid: string) => {
    try {
      await removeStaffMemberFirestore(uid);
      setStaffList((prev) => prev.filter((m) => m.uid !== uid));
      onToast('Staff access revoked.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to revoke staff member.', true);
    }
  };

  const handleDownloadArchive = async () => {
    setDownloadingArchive(true);
    try {
      const idToken = await user.getIdToken();
      const blob = await downloadProjectArchive(idToken);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'house-of-keysha-ai-studio-export.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onToast('Downloaded House of Keysha Handover ZIP archive (secret-free).');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to download project archive.', true);
    } finally {
      setDownloadingArchive(false);
    }
  };

  const clientWaHref = selectedBooking
    ? buildWhatsAppUrl(selectedBooking.phone, replyDraft)
    : '#';

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-[#232331] bg-[#111118] p-4">
          <p className="text-xs text-[#928ea3]">Total Bookings</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#f4f1fa]">
            {metrics.total}
          </p>
          <p className="mt-1 text-xs text-[#928ea3]">{metrics.activeCount} new / pending</p>
        </div>
        <div className="rounded-lg border border-[#232331] bg-[#111118] p-4">
          <p className="text-xs text-[#928ea3]">Confirmed &amp; Completed</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#4ec98a]">
            {metrics.confirmedCount}
          </p>
          <p className="mt-1 text-xs text-[#928ea3]">Active pipeline</p>
        </div>
        <div className="rounded-lg border border-[#232331] bg-[#111118] p-4">
          <p className="text-xs text-[#928ea3]">Confirmed Revenue</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#e8b84b]">
            {formatMoney(metrics.confirmedValue, currency)}
          </p>
          <p className="mt-1 text-xs text-[#928ea3]">Confirmed &amp; completed</p>
        </div>
        <div className="rounded-lg border border-[#232331] bg-[#111118] p-4">
          <p className="text-xs text-[#928ea3]">Deposits Recorded</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#f07eb0]">
            {metrics.depositsCollected}
          </p>
          <p className="mt-1 text-xs text-[#928ea3]">500 AED verified</p>
        </div>
      </div>

      {/* Staff Sub-Navigation & CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232331] pb-4">
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#232331] bg-[#0d0d14] p-1">
          <button
            type="button"
            onClick={() => setSubTab('inbox')}
            className={`inline-flex min-h-[36px] items-center gap-2 rounded px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'inbox'
                ? 'bg-[#e8b84b] font-semibold text-[#09090d]'
                : 'text-[#928ea3] hover:text-[#ece9f2]'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            Bookings ({bookings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('calendar')}
            className={`inline-flex min-h-[36px] items-center gap-2 rounded px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'calendar'
                ? 'bg-[#e8b84b] font-semibold text-[#09090d]'
                : 'text-[#928ea3] hover:text-[#ece9f2]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            Availability Calendar
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            className={`inline-flex min-h-[36px] items-center gap-2 rounded px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'settings'
                ? 'bg-[#e8b84b] font-semibold text-[#09090d]'
                : 'text-[#928ea3] hover:text-[#ece9f2]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            WhatsApp &amp; Access
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#e8b84b]/55 bg-[#111118] px-3.5 py-1.5 text-xs font-semibold text-[#f5d47a] whitespace-nowrap transition-colors hover:bg-[#e8b84b] hover:text-[#09090d]"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV ({filteredBookings.length})
        </button>
      </div>

      {/* TAB 1: CALENDAR BLOCK MANAGER */}
      {subTab === 'calendar' && (
        <div className="rounded-lg border border-[#232331] bg-[#111118] p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[#232331] pb-4">
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#f4f1fa]">
                Live Firestore Availability Manager
              </h3>
              <p className="text-xs text-[#928ea3]">
                Click any open hour to block private time or reopen a blocked slot. Updates reflect
                immediately on the public booking calendar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#928ea3]">
              <span className="text-[#4ec98a]">Confirmed</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#e8b84b]">Pending</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#f18f98]">Blocked</span>
            </div>
          </div>

          <BookingCalendar
            mode="staff"
            viewMonth={viewMonth}
            onChangeMonth={onChangeMonth}
            availabilityDays={availabilityDays}
            loading={loadingAvailability}
            selectedDate={selectedDate}
            onSelectDate={onSelectDate}
            selectedHour={null}
            durationHours={1}
            staffBookings={bookings}
            onToggleBlock={handleToggleBlock}
            busyBlockKey={busyBlockKey}
          />
        </div>
      )}

      {/* TAB 2: WHATSAPP BUSINESS & STAFF ACCESS SETTINGS */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-6 space-y-4 rounded-lg border border-[#232331] bg-[#111118] p-6"
          >
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#f4f1fa]">
                WhatsApp Business Configuration
              </h3>
              <p className="mt-1 text-xs text-[#928ea3]">
                Configure the WhatsApp Business number used for pre-filled client confirmation
                messages after booking.
              </p>
            </div>

            <div>
              <label
                htmlFor="settings-wa-number"
                className="mb-1.5 block text-xs font-medium text-[#928ea3]"
              >
                WhatsApp Business number (international digits only, no + or spaces)
              </label>
              <input
                id="settings-wa-number"
                type="text"
                value={waNumberInput}
                onChange={(e) => setWaNumberInput(e.target.value)}
                placeholder="971501234567"
                className="min-h-[44px] w-full rounded-md border border-[#232331] bg-[#0d0d14] px-3.5 py-2.5 font-mono text-sm text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="settings-biz-label"
                className="mb-1.5 block text-xs font-medium text-[#928ea3]"
              >
                Business display label
              </label>
              <input
                id="settings-biz-label"
                type="text"
                value={bizLabelInput}
                onChange={(e) => setBizLabelInput(e.target.value)}
                placeholder="House of Keysha"
                className="min-h-[44px] w-full rounded-md border border-[#232331] bg-[#0d0d14] px-3.5 py-2.5 text-sm text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-[#e8b84b] px-5 py-2 text-xs font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingSettings ? 'Saving...' : 'Save WhatsApp Settings'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-4 rounded-lg border border-[#232331] bg-[#111118] p-6">
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#f4f1fa]">
                Authorized Staff Access
              </h3>
              <p className="mt-1 text-xs text-[#928ea3]">
                Signed in as <span className="text-[#ece9f2]">{user.email}</span> (UID:{' '}
                <span className="font-mono text-[#e8b84b]">{user.uid}</span>).
              </p>
            </div>

            {isAdmin ? (
              <>
                <form onSubmit={handleAddStaff} className="space-y-3 border-t border-[#232331] pt-4">
                  <p className="text-xs font-medium text-[#c8c4d6]">Grant another staff member access</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={newStaffUid}
                      onChange={(e) => setNewStaffUid(e.target.value)}
                      placeholder="Firebase Auth UID"
                      className="min-h-[40px] rounded-md border border-[#232331] bg-[#0d0d14] px-3 py-2 font-mono text-xs text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                    />
                    <input
                      type="email"
                      value={newStaffEmail}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      placeholder="Verified email address"
                      className="min-h-[40px] rounded-md border border-[#232331] bg-[#0d0d14] px-3 py-2 text-xs text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={newStaffRole}
                      onChange={(e) => setNewStaffRole(e.target.value as 'staff' | 'admin')}
                      className="min-h-[40px] rounded-md border border-[#232331] bg-[#0d0d14] px-3 py-2 text-xs text-[#ece9f2]"
                    >
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button
                      type="submit"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#e8b84b]/60 px-4 py-2 text-xs font-medium text-[#f5d47a] hover:bg-[#e8b84b] hover:text-[#09090d]"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Staff
                    </button>
                  </div>
                </form>

                <div className="border-t border-[#232331] pt-3">
                  {loadingStaffList ? (
                    <p className="text-xs text-[#928ea3]">Loading staff roster...</p>
                  ) : staffList.length === 0 ? (
                    <p className="text-xs text-[#928ea3]">
                      Only the primary owner account ({BRAND_CONFIG.bootstrapAdminEmail}) currently
                      has dashboard access.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#232331] text-xs">
                      {staffList.map((member) => (
                        <li
                          key={member.uid}
                          className="flex items-center justify-between gap-2 py-2.5"
                        >
                          <div>
                            <p className="font-medium text-[#ece9f2]">
                              {member.email}{' '}
                              <span className="text-[#e8b84b] capitalize">· {member.role}</span>
                            </p>
                            <p className="font-mono text-[11px] text-[#928ea3]">{member.uid}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveStaff(member.uid)}
                            className="text-xs text-[#e05561] hover:underline"
                          >
                            Revoke
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-[#232331] pt-4">
                  <p className="text-xs font-medium text-[#c8c4d6]">
                    Complete Handover &amp; Source Export (Admin Only)
                  </p>
                  <p className="mt-1 text-[11px] text-[#928ea3]">
                    Downloads all project source files, tests, security rules, and complete handover
                    documentation as a secret-free ZIP archive (.env is strictly excluded).
                  </p>
                  <button
                    type="button"
                    disabled={downloadingArchive}
                    onClick={handleDownloadArchive}
                    className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-md border border-[#e8b84b]/60 bg-[#0d0d14] px-4 py-2 text-xs font-semibold text-[#f5d47a] transition-colors hover:bg-[#e8b84b] hover:text-[#09090d] disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingArchive ? 'Preparing ZIP...' : 'Download Handover ZIP Package'}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-[#928ea3]">
                Contact the primary administrator to manage staff permissions.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BOOKINGS INBOX, SEARCH, FILTER, SORT, DETAILS & NOTES */}
      {subTab === 'inbox' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Filterable & Sortable Table */}
          <div className="lg:col-span-7 rounded-lg border border-[#232331] bg-[#111118] p-4 sm:p-5">
            <div className="mb-4 space-y-3">
              {/* Search & Sort Row */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#928ea3]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search ref, client, phone, service, or notes..."
                    className="min-h-[40px] w-full rounded-md border border-[#232331] bg-[#0d0d14] py-2 pl-9 pr-3 text-xs text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3.5 w-3.5 text-[#928ea3]" />
                  <select
                    aria-label="Sort bookings"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    className="min-h-[40px] rounded-md border border-[#232331] bg-[#0d0d14] px-2.5 py-2 text-xs text-[#ece9f2] focus:border-[#e8b84b] focus:outline-none"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="upcoming">Upcoming Slot</option>
                    <option value="highest">Highest Total</option>
                    <option value="lowest">Lowest Total</option>
                  </select>
                </div>
              </div>

              {/* Status, Deposit & Location Filter Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#232331] bg-[#0d0d14] p-0.5">
                  {(['all', ...BOOKING_STATUSES] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                        statusFilter === st
                          ? 'bg-[#232331] text-[#f5d47a]'
                          : 'text-[#928ea3] hover:text-[#ece9f2]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by host"
                    value={hostFilter}
                    onChange={(e) => setHostFilter(e.target.value as 'all' | SessionHost)}
                    className="rounded-md border border-[#232331] bg-[#0d0d14] px-2.5 py-1 text-[11px] text-[#c8c4d6]"
                  >
                    <option value="all">All Hosts</option>
                    <option value="keysha">Mistress Keysha</option>
                    <option value="becky">Becky</option>
                    <option value="duo">Keysha &amp; Becky Duo</option>
                  </select>
                  <select
                    aria-label="Filter by request type"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as 'all' | BookingRecordType)}
                    className="rounded-md border border-[#232331] bg-[#0d0d14] px-2.5 py-1 text-[11px] text-[#c8c4d6]"
                  >
                    <option value="all">Bookings &amp; Enquiries</option>
                    <option value="booking">Bookings Only</option>
                    <option value="enquiry">Enquiries Only</option>
                  </select>
                  <select
                    aria-label="Filter by deposit status"
                    value={depositFilter}
                    onChange={(e) => setDepositFilter(e.target.value as 'all' | 'paid' | 'unpaid')}
                    className="rounded-md border border-[#232331] bg-[#0d0d14] px-2.5 py-1 text-[11px] text-[#c8c4d6]"
                  >
                    <option value="all">All Deposits</option>
                    <option value="paid">Deposit Paid</option>
                    <option value="unpaid">Deposit Unpaid</option>
                  </select>
                  <select
                    aria-label="Filter by location"
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value as 'all' | 'incall' | 'outcall')}
                    className="rounded-md border border-[#232331] bg-[#0d0d14] px-2.5 py-1 text-[11px] text-[#c8c4d6]"
                  >
                    <option value="all">Incall &amp; Outcall</option>
                    <option value="incall">Incall Only</option>
                    <option value="outcall">Outcall Only</option>
                  </select>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="space-y-2 py-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-14 animate-pulse rounded bg-[#16161f]" />
                ))}
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="py-16 text-center text-sm text-[#928ea3]">
                <p className="font-medium text-[#ece9f2]">
                  {bookings.length === 0
                    ? 'No client bookings yet'
                    : 'No bookings match the current filters'}
                </p>
                <p className="mt-1.5 text-xs">
                  {bookings.length === 0
                    ? 'Incoming client booking requests submitted on the public site will appear here in real time.'
                    : 'Try clearing your search or status filter.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#232331] text-[11px] font-medium text-[#928ea3]">
                      <th className="py-2.5 pr-3">Reference</th>
                      <th className="py-2.5 px-3">Client</th>
                      <th className="py-2.5 px-3">Schedule</th>
                      <th className="py-2.5 px-3 text-right">Quote</th>
                      <th className="py-2.5 pl-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1c1c28]">
                    {filteredBookings.map((b) => {
                      const isActive = selectedBooking?.ref === b.ref;
                      const stInfo = STATUS_STYLE[b.status] ?? STATUS_STYLE.new;
                      return (
                        <tr
                          key={b.ref}
                          onClick={() => {
                            setSelectedRef(b.ref);
                            setReplyDraft('');
                          }}
                          className={`cursor-pointer transition-colors ${
                            isActive ? 'bg-[#1a1925]' : 'hover:bg-[#16161f]'
                          }`}
                        >
                          <td className="py-3 pr-3 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono tabular-nums font-semibold text-[#e8b84b]">
                                {b.ref}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                  HOST_STYLE[b.host].badgeClass
                                }`}
                              >
                                {HOST_STYLE[b.host].shortLabel}
                              </span>
                              {b.recordType === 'enquiry' && (
                                <span className="rounded border border-[#b6a6e6]/40 bg-[#b6a6e6]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#d4c9f7]">
                                  Enquiry
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#928ea3]">{b.packageName}</div>
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-medium text-[#ece9f2]">{b.name}</div>
                            <div className="mt-0.5 font-mono text-[11px] text-[#928ea3]">
                              {b.phone}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-mono tabular-nums text-[#ece9f2]">
                              {b.recordType === 'enquiry'
                                ? 'Enquiry'
                                : b.slotDate === 'Flexible'
                                  ? 'Flexible'
                                  : formatDateDisplay(b.slotDate)}
                            </div>
                            <div className="mt-0.5 font-mono tabular-nums text-[11px] text-[#928ea3]">
                              {b.recordType === 'enquiry'
                                ? 'No slot lock'
                                : b.slotDate === 'Flexible'
                                  ? `${b.hours} hr`
                                  : formatTimeRange(b.slotStartHour, b.hours)}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top text-right">
                            <div className="font-mono tabular-nums font-semibold text-[#ece9f2]">
                              {b.recordType === 'enquiry' ? '—' : formatMoney(b.totalAed, currency)}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#928ea3]">
                              {b.recordType === 'enquiry'
                                ? 'General enquiry'
                                : b.depositPaid
                                  ? 'Deposit paid'
                                  : b.hours > 1
                                    ? 'Deposit due'
                                    : 'No deposit'}
                            </div>
                          </td>
                          <td className="py-3 pl-3 align-top text-right">
                            <span className={`font-semibold ${stInfo.colorClass}`}>
                              {stInfo.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Booking Detail Inspector, Internal Notes & Reply Composer */}
          <div className="lg:col-span-5 rounded-lg border border-[#232331] bg-[#111118] p-5">
            {!selectedBooking ? (
              <div className="flex h-full min-h-[320px] items-center justify-center text-center text-sm text-[#928ea3]">
                Select a booking request to view full details, edit internal notes, and draft a
                WhatsApp response.
              </div>
            ) : (
              <div className="space-y-5">
                {/* Header */}
                <div className="flex items-start justify-between gap-3 border-b border-[#232331] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#928ea3]">
                      <span className="font-mono font-semibold text-[#e8b84b]">
                        {selectedBooking.ref}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#ece9f2] font-medium">{selectedBooking.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedBooking.outcall ? 'Outcall' : 'Incall'}</span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#928ea3]">{selectedBooking.phone}</p>
                  </div>

                  {/* Two-step inline delete confirmation */}
                  {confirmDeleteRef === selectedBooking.ref ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleDeleteBooking(selectedBooking)}
                        className="rounded bg-[#e05561] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRef(null)}
                        className="rounded border border-[#232331] px-2 py-1 text-[11px] text-[#928ea3]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRef(selectedBooking.ref)}
                      aria-label={`Delete booking ${selectedBooking.ref}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#232331] text-[#928ea3] transition-colors hover:border-[#e05561] hover:text-[#e05561]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Full Session Details */}
                <div className="space-y-1.5 rounded-md border border-[#232331] bg-[#0d0d14] p-3.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#928ea3]">Host</span>
                    <span className="font-medium text-[#ece9f2]">
                      {formatHostLabel(selectedBooking.host)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#928ea3]">
                      {selectedBooking.recordType === 'enquiry' ? 'Request Type' : 'Session'}
                    </span>
                    <span className="font-medium text-[#ece9f2]">
                      {selectedBooking.recordType === 'enquiry'
                        ? 'General Enquiry'
                        : `${selectedBooking.packageName} (${selectedBooking.hours} hr)`}
                    </span>
                  </div>
                  {selectedBooking.recordType !== 'enquiry' && (
                    <>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#928ea3]">Schedule</span>
                        <span className="font-mono tabular-nums text-[#ece9f2]">
                          {selectedBooking.slotDate === 'Flexible'
                            ? 'Flexible'
                            : `${formatDateDisplay(selectedBooking.slotDate)} · ${formatTimeRange(
                                selectedBooking.slotStartHour,
                                selectedBooking.hours
                              )}`}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#928ea3]">Fixed Total</span>
                        <span className="font-mono tabular-nums font-semibold text-[#e8b84b]">
                          {formatMoney(selectedBooking.totalAed, currency)}
                        </span>
                      </div>
                    </>
                  )}
                  {selectedBooking.services.length > 0 && (
                    <div className="pt-1.5 border-t border-[#1e1e2b]">
                      <span className="text-[#928ea3]">Services: </span>
                      <span className="text-[#d7d3e3]">{selectedBooking.services.join(', ')}</span>
                    </div>
                  )}
                  {selectedBooking.extras.length > 0 && (
                    <div>
                      <span className="text-[#928ea3]">Extras: </span>
                      <span className="text-[#f07eb0]">{selectedBooking.extras.join(', ')}</span>
                    </div>
                  )}
                  {selectedBooking.note && (
                    <div className="pt-1.5 border-t border-[#1e1e2b] italic text-[#b9b4c9]">
                      Client note: “{selectedBooking.note}”
                    </div>
                  )}
                </div>

                {/* 5-Status Selector & Deposit Control */}
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="detail-status" className="text-xs font-medium text-[#928ea3]">
                    Status:
                  </label>
                  <select
                    id="detail-status"
                    disabled={busyAction !== null}
                    value={selectedBooking.status}
                    onChange={(e) =>
                      handleStatusChange(selectedBooking, e.target.value as BookingStatus)
                    }
                    className="min-h-[38px] rounded-md border border-[#232331] bg-[#0d0d14] px-3 py-1.5 text-xs font-medium text-[#ece9f2] focus:border-[#e8b84b] focus:outline-none"
                  >
                    {BOOKING_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {STATUS_STYLE[st].label}
                      </option>
                    ))}
                  </select>

                  {selectedBooking.recordType !== 'enquiry' && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleToggleDeposit(selectedBooking)}
                      className={`min-h-[38px] rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                        selectedBooking.depositPaid
                          ? 'border-[#4ec98a]/50 bg-[#4ec98a]/12 text-[#4ec98a]'
                          : 'border-[#232331] bg-[#0d0d14] text-[#ece9f2] hover:border-[#e8b84b]'
                      }`}
                    >
                      {selectedBooking.depositPaid ? 'Deposit Paid ✓' : 'Mark Deposit Paid'}
                    </button>
                  )}
                </div>

                {/* Internal Private Staff Notes */}
                <div className="space-y-2 border-t border-[#232331] pt-4">
                  <div className="flex items-center justify-between">
                    <label htmlFor="staff-notes" className="text-xs font-medium text-[#928ea3]">
                      Internal Staff Notes (private)
                    </label>
                    <button
                      type="button"
                      disabled={busyAction === `${selectedBooking.ref}-notes`}
                      onClick={handleSaveNotes}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#e8b84b] hover:text-[#f5d47a]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save Notes
                    </button>
                  </div>
                  <textarea
                    id="staff-notes"
                    rows={2}
                    maxLength={1200}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Verification status, VIP preferences, suite prep notes..."
                    className="w-full rounded-md border border-[#232331] bg-[#0d0d14] p-2.5 text-xs text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                  />
                </div>

                {/* Quick Templates & Gemini Reply Composer */}
                <div className="space-y-2.5 border-t border-[#232331] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#928ea3]">WhatsApp Reply Composer</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedBooking.recordType === 'enquiry'
                        ? STAFF_ENQUIRY_TEMPLATE_KEYS
                        : STAFF_BOOKING_TEMPLATE_KEYS
                      ).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setReplyDraft(buildStaffReplyTemplate(key, selectedBooking))}
                          className="rounded border border-[#232331] bg-[#0d0d14] px-2.5 py-1 text-[11px] text-[#c8c4d6] hover:border-[#e8b84b] hover:text-[#f5d47a]"
                        >
                          {key}
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    rows={5}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="Select a quick template or generate a tailored reply..."
                    className="w-full rounded-md border border-[#232331] bg-[#0d0d14] p-3 text-xs leading-relaxed text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={draftingAi}
                      onClick={() =>
                        handleAiReply(
                          selectedBooking.recordType === 'enquiry'
                            ? 'reply to private enquiry'
                            : selectedBooking.hours > 1
                              ? 'confirm and deposit'
                              : 'confirm'
                        )
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#e8b84b] px-3.5 py-2 text-xs font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {draftingAi ? 'Drafting...' : 'Generate AI Reply'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyDraft}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#232331] px-3 py-2 text-xs font-medium text-[#ece9f2] hover:border-[#e8b84b]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </button>
                    <a
                      href={clientWaHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#232331] px-3 py-2 text-xs font-medium text-[#ece9f2] hover:border-[#e8b84b] ${
                        !replyDraft.trim() ? 'pointer-events-none opacity-45' : ''
                      }`}
                    >
                      WhatsApp Client
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
