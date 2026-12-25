import { useMemo } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, Lock, Unlock } from 'lucide-react';
import {
  BRAND_CONFIG,
  BookingRequest,
  DayAvailability,
  checkSlotFit,
  formatDateDisplay,
  formatHourLabel,
  formatTimeRange,
  getDubaiNow,
  getRequiredHours,
} from '../shared/catalog';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface BookingCalendarProps {
  mode: 'client' | 'staff';
  viewMonth: string; // 'YYYY-MM'
  onChangeMonth: (nextMonth: string) => void;
  availabilityDays: Record<string, DayAvailability>;
  loading: boolean;
  selectedDate: string; // 'YYYY-MM-DD'
  onSelectDate: (dateKey: string) => void;
  selectedHour: number | null;
  onSelectSlot?: (dateKey: string, hour: number | null) => void;
  durationHours: number;
  isFlexible?: boolean;
  onToggleFlexible?: (flex: boolean) => void;
  // Staff-only props
  staffBookings?: BookingRequest[];
  onToggleBlock?: (dateKey: string, hour: number | 'ALL') => void;
  busyBlockKey?: string | null;
  compact?: boolean;
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function BookingCalendar({
  mode,
  viewMonth,
  onChangeMonth,
  availabilityDays,
  loading,
  selectedDate,
  onSelectDate,
  selectedHour,
  onSelectSlot,
  durationHours,
  isFlexible = false,
  onToggleFlexible,
  staffBookings = [],
  onToggleBlock,
  busyBlockKey = null,
  compact = false,
}: BookingCalendarProps) {
  const dubaiNow = useMemo(() => getDubaiNow(), []);
  const todayKey = dubaiNow.dateKey;
  const currentMonthKey = todayKey.slice(0, 7);

  const calendarCells = useMemo(() => {
    const [y, m] = viewMonth.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1);
    const startWeekday = firstDay.getDay();
    const totalDays = new Date(y, m, 0).getDate();

    const cells: Array<{ dateKey: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateKey, dayNum: d });
    }
    return cells;
  }, [viewMonth]);

  const selectedDaySlots: DayAvailability | undefined = availabilityDays[selectedDate];

  const highlightedHours = useMemo(() => {
    if (mode !== 'client' || isFlexible || selectedHour === null) return new Set<number>();
    return new Set(getRequiredHours(selectedHour, durationHours));
  }, [mode, isFlexible, selectedHour, durationHours]);

  // Map each (date, hour) -> booking ref for Staff view visibility
  const staffSlotBookingMap = useMemo(() => {
    const map = new Map<string, BookingRequest>();
    if (mode !== 'staff') return map;
    for (const b of staffBookings) {
      if (b.status === 'cancelled' || b.slotDate !== selectedDate || b.slotStartHour === null) continue;
      for (const hr of getRequiredHours(b.slotStartHour, b.hours)) {
        map.set(String(hr), b);
      }
    }
    return map;
  }, [mode, staffBookings, selectedDate]);

  const isDayFullyBlocked = useMemo(() => {
    if (!selectedDaySlots) return false;
    return BRAND_CONFIG.operatingHours.every((hr) => selectedDaySlots[String(hr)] === 'blocked');
  }, [selectedDaySlots]);

  const openCountForSelectedDay = useMemo(() => {
    return BRAND_CONFIG.operatingHours.filter((hr) => {
      if (mode === 'client' && selectedDate === todayKey && hr <= dubaiNow.hour) return false;
      return checkSlotFit(selectedDaySlots, hr, durationHours).available;
    }).length;
  }, [selectedDaySlots, durationHours, mode, selectedDate, todayKey, dubaiNow.hour]);

  return (
    <div className={`grid gap-6 ${compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
      {/* Left: Monthly Date Grid */}
      <div className={compact ? '' : 'lg:col-span-6'}>
        <div className="flex items-center justify-between pb-4">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-[#e8b84b]" />
            <h3 className="font-display text-xl font-semibold text-[#f4f1fa]">
              {formatMonthTitle(viewMonth)}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={mode === 'client' && viewMonth <= currentMonthKey}
              onClick={() => onChangeMonth(shiftMonth(viewMonth, -1))}
              aria-label="Previous month"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#232331] bg-[#0d0d14] text-[#ece9f2] transition-colors hover:border-[#e8b84b] disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(viewMonth, 1))}
              aria-label="Next month"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#232331] bg-[#0d0d14] text-[#ece9f2] transition-colors hover:border-[#e8b84b]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#928ea3] pb-2">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell.dateKey || cell.dayNum === null) {
              return <div key={`empty-${idx}`} className="h-12" />;
            }
            const dateKey = cell.dateKey;
            const isPast = dateKey < todayKey;
            const dayMap = availabilityDays[dateKey];
            const openStarts = BRAND_CONFIG.operatingHours.filter((hr) => {
              if (mode === 'client' && dateKey === todayKey && hr <= dubaiNow.hour) return false;
              return checkSlotFit(dayMap, hr, mode === 'client' ? durationHours : 1).available;
            }).length;
            const isSelected = selectedDate === dateKey && !isFlexible;
            const isDisabled = mode === 'client' && (isPast || (!loading && openStarts === 0));

            return (
              <button
                key={dateKey}
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  if (onToggleFlexible && isFlexible) onToggleFlexible(false);
                  onSelectDate(dateKey);
                }}
                className={`relative flex h-12 flex-col items-center justify-center rounded-md border text-xs transition-all duration-150 ${
                  isSelected
                    ? 'border-[#e8b84b] bg-[#e8b84b] font-semibold text-[#09090d]'
                    : isDisabled
                      ? 'border-transparent bg-[#0d0d14]/45 text-[#4a4759] cursor-not-allowed'
                      : 'border-[#232331] bg-[#0d0d14] text-[#ece9f2] hover:border-[#e8b84b]/60 hover:bg-[#16161f]'
                }`}
              >
                <span className="font-mono tabular-nums text-[13px] leading-none">
                  {cell.dayNum}
                </span>
                {!isPast && (
                  <span
                    className={`mt-1 font-mono tabular-nums text-[10px] leading-none ${
                      isSelected
                        ? 'text-[#09090d]/80'
                        : openStarts > 0
                          ? 'text-[#4ec98a]'
                          : 'text-[#e05561]'
                    }`}
                  >
                    {loading ? '·' : openStarts > 0 ? `${openStarts} open` : 'Full'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#232331] pt-3 text-xs text-[#928ea3]">
          <span>
            {mode === 'client'
              ? `Showing consecutive ${durationHours} hr openings`
              : 'Click a date to manage hourly blocks'}
          </span>
          {mode === 'client' && onToggleFlexible && (
            <button
              type="button"
              onClick={() => {
                const next = !isFlexible;
                onToggleFlexible(next);
                if (next && onSelectSlot) {
                  onSelectSlot('Flexible', null);
                }
              }}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                isFlexible
                  ? 'border-[#e8b84b] bg-[#e8b84b]/15 text-[#f5d47a]'
                  : 'border-[#232331] text-[#c8c4d6] hover:border-[#e8b84b]/60'
              }`}
            >
              {isFlexible ? 'Flexible Schedule Active' : 'Prefer Flexible Time'}
            </button>
          )}
        </div>
      </div>

      {/* Right: Time Slots for Selected Date */}
      <div className={compact ? '' : 'lg:col-span-6 border-t border-[#232331] pt-5 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0'}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#928ea3]">
              <Clock className="h-3.5 w-3.5 text-[#e8b84b]" />
              <span>{BRAND_CONFIG.timezone} · Dubai Time</span>
            </div>
            <h4 className="mt-1 font-display text-xl font-semibold text-[#f4f1fa]">
              {isFlexible ? 'Flexible Date & Time' : formatDateDisplay(selectedDate)}
            </h4>
          </div>

          {mode === 'client' ? (
            <span className="font-mono tabular-nums text-xs text-[#928ea3]">
              {isFlexible
                ? 'Coordinate on WhatsApp'
                : `${openCountForSelectedDay} available`}
            </span>
          ) : (
            onToggleBlock && (
              <button
                type="button"
                disabled={busyBlockKey === `${selectedDate}-ALL`}
                onClick={() => onToggleBlock(selectedDate, 'ALL')}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  isDayFullyBlocked
                    ? 'border-[#4ec98a]/50 bg-[#4ec98a]/10 text-[#4ec98a] hover:bg-[#4ec98a]/20'
                    : 'border-[#e05561]/50 bg-[#e05561]/10 text-[#f18f98] hover:bg-[#e05561]/20'
                }`}
              >
                {isDayFullyBlocked ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    Unblock Full Day
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    Block Full Day
                  </>
                )}
              </button>
            )
          )}
        </div>

        {isFlexible && mode === 'client' ? (
          <div className="rounded-lg border border-[#232331] bg-[#0d0d14] p-5 text-sm leading-relaxed text-[#928ea3]">
            <p className="font-medium text-[#ece9f2]">Flexible scheduling selected</p>
            <p className="mt-1.5">
              You can submit your session request now and propose preferred windows directly via
              WhatsApp, or pick any date on the calendar to lock an exact slot immediately.
            </p>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {BRAND_CONFIG.operatingHours.map((hr) => (
              <div
                key={hr}
                className="h-14 animate-pulse rounded-md border border-[#232331] bg-[#16161f]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {BRAND_CONFIG.operatingHours.map((hr) => {
              const rawState = selectedDaySlots?.[String(hr)] ?? 'available';
              const fit = checkSlotFit(selectedDaySlots, hr, durationHours);
              const isInWindow = highlightedHours.has(hr);
              const isStartSelected = !isFlexible && selectedHour === hr && mode === 'client';
              const staffBooking = staffSlotBookingMap.get(String(hr));

              if (mode === 'staff') {
                const isBooked = Boolean(staffBooking);
                const isBlocked = rawState === 'blocked';
                const isBusy = busyBlockKey === `${selectedDate}-${hr}`;
                return (
                  <button
                    key={hr}
                    type="button"
                    disabled={isBooked || isBusy}
                    onClick={() => onToggleBlock?.(selectedDate, hr)}
                    className={`flex min-h-[60px] flex-col items-start justify-between rounded-md border px-3 py-2 text-left transition-colors ${
                      isBooked
                        ? staffBooking?.status === 'confirmed'
                          ? 'border-[#4ec98a]/40 bg-[#4ec98a]/10 text-[#ece9f2] cursor-default'
                          : 'border-[#e8b84b]/40 bg-[#e8b84b]/10 text-[#ece9f2] cursor-default'
                        : isBlocked
                          ? 'border-[#e05561]/45 bg-[#e05561]/10 text-[#f18f98] hover:bg-[#e05561]/20'
                          : 'border-[#232331] bg-[#0d0d14] text-[#ece9f2] hover:border-[#e8b84b]/60'
                    }`}
                  >
                    <span className="font-mono tabular-nums text-xs font-semibold">
                      {formatHourLabel(hr)}
                    </span>
                    <span className="w-full truncate text-[11px] font-medium">
                      {isBooked
                        ? `${staffBooking?.ref} · ${staffBooking?.name}`
                        : isBlocked
                          ? 'Blocked · Click to open'
                          : 'Open · Click to block'}
                    </span>
                  </button>
                );
              }

              // Client Mode Slot Button
              const isPassedToday = selectedDate === todayKey && hr <= dubaiNow.hour;
              const canPick = !isPassedToday && fit.available;
              return (
                <button
                  key={hr}
                  type="button"
                  disabled={!canPick}
                  onClick={() => onSelectSlot?.(selectedDate, hr)}
                  className={`flex min-h-[58px] flex-col items-start justify-between rounded-md border px-3 py-2 text-left transition-all duration-150 ${
                    isStartSelected
                      ? 'border-[#e8b84b] bg-[#e8b84b] text-[#09090d]'
                      : isInWindow
                        ? 'border-[#e8b84b]/70 bg-[#e8b84b]/18 text-[#f5d47a]'
                        : canPick
                          ? 'border-[#232331] bg-[#0d0d14] text-[#ece9f2] hover:border-[#e8b84b]/70 hover:bg-[#16161f]'
                          : 'border-[#1b1b26] bg-[#0b0b11] text-[#5c586e] cursor-not-allowed'
                  }`}
                >
                  <span className="font-mono tabular-nums text-xs font-semibold">
                    {formatHourLabel(hr)}
                  </span>
                  <span
                    className={`w-full truncate text-[11px] ${
                      isStartSelected
                        ? 'font-semibold text-[#09090d]'
                        : isInWindow
                          ? 'text-[#f5d47a]'
                          : canPick
                            ? 'text-[#4ec98a]'
                            : rawState === 'blocked'
                              ? 'text-[#e05561]/80'
                              : 'text-[#6e6a82]'
                    }`}
                  >
                    {isStartSelected
                      ? 'Selected start'
                      : isInWindow
                        ? 'Included in session'
                        : canPick
                          ? 'Available'
                          : isPassedToday
                            ? 'Passed'
                            : fit.reason ?? 'Unavailable'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {mode === 'client' && !isFlexible && selectedHour !== null && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#232331] pt-3 text-xs">
            <span className="text-[#928ea3]">Selected window</span>
            <span className="font-mono tabular-nums font-semibold text-[#f5d47a]">
              {formatDateDisplay(selectedDate)} · {formatTimeRange(selectedHour, durationHours)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
