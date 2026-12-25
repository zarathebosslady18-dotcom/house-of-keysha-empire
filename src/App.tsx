import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Calendar, Check, MessageCircle, Send } from 'lucide-react';
import {
  BRAND_CONFIG,
  BUSINESS_CONTACTS,
  BookingContextSnapshot,
  CurrencyCode,
  DayAvailability,
  EXTRAS,
  PACKAGES,
  PublicSettings,
  SERVICES,
  SessionHost,
  SessionPackage,
  calculateQuote,
  checkSlotFit,
  formatDateDisplay,
  formatHostRoleLabel,
  formatHourLabel,
  formatMoney,
  formatMoneyRaw,
  formatTimeRange,
  getDubaiNow,
  resolveBookingHost,
  toDateKey,
} from './shared/catalog';
import {
  fetchMonthAvailabilityFirestore,
  fetchPublicSettingsFirestore,
} from './lib/firestoreBookings';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { GallerySection } from './components/GallerySection';
import { BookingCalendar } from './components/BookingCalendar';
import { BookingModal } from './components/BookingModal';
import { ConciergeChat } from './components/ConciergeChat';
import { FaqSection } from './components/FaqSection';
import { AgeGateModal } from './components/AgeGateModal';
import { LegalPolicyModal, type PolicyKey } from './components/LegalPolicies';
import { StaffPortal } from './components/StaffPortal';

function getInitialDateKey(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return toDateKey(tomorrow);
}

function isStaffLocation(pathname: string, hash: string): boolean {
  const cleanHash = hash.replace(/^#/, '');
  return (
    pathname === '/staff' ||
    pathname.startsWith('/staff/') ||
    cleanHash === '/staff' ||
    cleanHash === 'staff' ||
    cleanHash.startsWith('/staff/')
  );
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [hash, setHash] = useState<string>(() => window.location.hash);

  useEffect(() => {
    const syncLocation = () => {
      setPathname(window.location.pathname);
      setHash(window.location.hash);
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, []);

  const navigate = useCallback((target: string) => {
    if (window.location.pathname !== target || window.location.hash) {
      window.history.pushState({}, '', target);
      setPathname(target);
      setHash('');
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  // Invisible owner keyboard shortcut (Ctrl/Cmd + Shift + K) for iframe previews without a URL bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/staff');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  // Isolated protected /staff route — zero public exposure
  if (isStaffLocation(pathname, hash)) {
    return (
      <>
        <StaffPortal onNavigateHome={() => navigate('/')} onToast={showToast} />
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-md border px-5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
              toast.err
                ? 'border-[#e05561]/60 bg-[#1a1116]/95 text-[#f4a5ad]'
                : 'border-[#e8b84b]/50 bg-[#16161f]/95 text-[#f4f1fa]'
            }`}
          >
            {toast.msg}
          </div>
        )}
      </>
    );
  }

  return (
    <PublicStorefront
      showToast={showToast}
      toast={toast}
      onOpenStaffRoute={() => navigate('/staff')}
    />
  );
}

interface PublicStorefrontProps {
  showToast: (msg: string, err?: boolean) => void;
  toast: { msg: string; err: boolean } | null;
  onOpenStaffRoute: () => void;
}

function PublicStorefront({ showToast, toast, onOpenStaffRoute }: PublicStorefrontProps) {
  const initialDate = useMemo(() => getInitialDateKey(), []);
  const [currency, setCurrency] = useState<CurrencyCode>('AED');
  const [publicSettings, setPublicSettings] = useState<PublicSettings>({
    whatsappNumber:
      (import.meta.env.VITE_WHATSAPP_BUSINESS_NUMBER as string | undefined)?.replace(/\D/g, '') ||
      BUSINESS_CONTACTS.whatsappNumber,
    businessLabel: BRAND_CONFIG.brand,
  });

  // Session builder state
  const [hours, setHours] = useState<number>(1);
  const [explicitPackageId, setExplicitPackageId] = useState<string | null>('curated');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedExtraIds, setSelectedExtraIds] = useState<string[]>([]);
  const [outcall, setOutcall] = useState<boolean>(false);
  const [sessionHostFilter, setSessionHostFilter] = useState<'all' | SessionHost>('all');

  // Live Firestore Calendar state
  const [viewMonth, setViewMonth] = useState<string>(() => initialDate.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [isFlexible, setIsFlexible] = useState<boolean>(false);
  const [availabilityDays, setAvailabilityDays] = useState<Record<string, DayAvailability>>({});
  const [loadingAvailability, setLoadingAvailability] = useState<boolean>(true);

  // Modals
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [activePolicy, setActivePolicy] = useState<PolicyKey | null>(null);

  const loadAvailability = useCallback(
    async (monthStr: string) => {
      setLoadingAvailability(true);
      try {
        const days = await fetchMonthAvailabilityFirestore(monthStr);
        setAvailabilityDays(days);
      } catch {
        showToast('Unable to refresh live calendar availability.', true);
      } finally {
        setLoadingAvailability(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadAvailability(viewMonth);
  }, [viewMonth, loadAvailability]);

  useEffect(() => {
    fetchPublicSettingsFirestore().then((settings) => {
      setPublicSettings({
        ...settings,
        whatsappNumber: settings.whatsappNumber || BUSINESS_CONTACTS.whatsappNumber,
      });
    });
  }, []);

  // Clear selected slot if duration change causes overlap
  useEffect(() => {
    if (isFlexible || selectedHour === null) return;
    const dayMap = availabilityDays[selectedDate];
    if (!dayMap) return;
    const fit = checkSlotFit(dayMap, selectedHour, hours);
    if (!fit.available) {
      setSelectedHour(null);
      showToast(`Adjusted duration (${hours} hr) requires a new open time slot.`, true);
    }
  }, [hours, selectedDate, selectedHour, isFlexible, availabilityDays, showToast]);

  const quote = useMemo(
    () =>
      calculateQuote({
        hours,
        selectedServiceIds,
        selectedExtraIds,
        outcall,
        explicitPackageId,
      }),
    [hours, selectedServiceIds, selectedExtraIds, outcall, explicitPackageId]
  );

  const keyshaServices = useMemo(() => SERVICES.filter((s) => s.host === 'keysha'), []);
  const beckyServices = useMemo(() => SERVICES.filter((s) => s.host === 'becky'), []);

  const filteredPackages = useMemo(() => {
    if (sessionHostFilter === 'all') return PACKAGES;
    return PACKAGES.filter((pkg) => pkg.host === sessionHostFilter);
  }, [sessionHostFilter]);

  const activeHostLabel = useMemo(() => {
    const resolvedHost = resolveBookingHost({
      explicitPackageId: quote.matchedPackage?.id ?? explicitPackageId,
      selectedServiceIds,
      selectedExtraIds,
    });
    return {
      label: formatHostRoleLabel(resolvedHost),
      tone: resolvedHost,
    };
  }, [quote.matchedPackage, explicitPackageId, selectedExtraIds, selectedServiceIds]);

  const dubaiNow = useMemo(() => getDubaiNow(), []);
  const todayKey = dubaiNow.dateKey;
  const openSlotsToday = useMemo(() => {
    const todayMap = availabilityDays[todayKey];
    if (!todayMap) return null;
    return BRAND_CONFIG.operatingHours.filter(
      (hr) => hr > dubaiNow.hour && checkSlotFit(todayMap, hr, 1).available
    ).length;
  }, [availabilityDays, todayKey, dubaiNow.hour]);

  const openSlotsForSelectedDateText = useMemo(() => {
    if (isFlexible) return 'Client chose Flexible schedule.';
    const dayMap = availabilityDays[selectedDate];
    if (!dayMap) return '';
    const open = BRAND_CONFIG.operatingHours.filter((hr) => checkSlotFit(dayMap, hr, hours).available);
    if (open.length === 0) {
      return `${formatDateDisplay(selectedDate)} (${selectedDate}): No open ${hours} hr slots.`;
    }
    return `${formatDateDisplay(selectedDate)} (${selectedDate}) open start times for ${hours} hr: ${open
      .map((h) => formatHourLabel(h))
      .join(', ')} GST.`;
  }, [availabilityDays, selectedDate, hours, isFlexible]);

  const conciergeContext: BookingContextSnapshot = useMemo(
    () => ({
      activePackageName: quote.matchedPackage?.name ?? null,
      hours: quote.hours,
      services: quote.serviceNames,
      extras: quote.extras.map((e) => e.name),
      outcall: quote.outcall,
      totalAed: quote.totalAed,
      currency,
      selectedDate: isFlexible ? 'Flexible' : selectedDate,
      selectedHour: isFlexible ? null : selectedHour,
      depositRequired: quote.depositRequired,
      openSlotsSummary: openSlotsForSelectedDateText,
    }),
    [quote, currency, isFlexible, selectedDate, selectedHour, openSlotsForSelectedDateText]
  );

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectPackage = (pkg: SessionPackage) => {
    setExplicitPackageId(pkg.id);
    setHours(pkg.defaultHours);
    const matchingSvcIds = SERVICES.filter((s) =>
      pkg.services.some((ps) => ps.toLowerCase() === s.name.toLowerCase())
    ).map((s) => s.id);
    setSelectedServiceIds(matchingSvcIds);
    scrollToSection('calendar-step');
    showToast(`${pkg.name} loaded — select your time slot below.`);
  };

  const toggleService = (id: string) => {
    setExplicitPackageId(null);
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleExtra = (id: string) => {
    setSelectedExtraIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    setSelectedHour(null);
    const targetMonth = dateKey.slice(0, 7);
    if (targetMonth !== viewMonth) {
      setViewMonth(targetMonth);
    }
  };

  const handleSelectSlot = (dateKey: string, hour: number | null) => {
    if (dateKey === 'Flexible') {
      setIsFlexible(true);
      setSelectedHour(null);
      return;
    }
    setIsFlexible(false);
    setSelectedDate(dateKey);
    setSelectedHour(hour);
  };

  return (
    <div className="min-h-screen bg-[#09090d] text-[#ece9f2]">
      <AgeGateModal />

      <Navbar onBookNow={() => scrollToSection('booking')} />

      <main>
        <HeroSection
          openSlotsToday={openSlotsToday}
          onReserveClick={() => scrollToSection('booking')}
        />

        <GallerySection currency={currency} onBookPackage={handleSelectPackage} />

        {/* Signature Sessions Section — Clear Keysha vs. Becky Distinction */}
        <section id="sessions" className="border-t border-[#1c1c28] py-16 sm:py-20 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
            <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="text-xs font-medium tracking-[0.2em] text-[#f07eb0]">
                  02. Signature Menu
                </p>
                <h2 className="mt-2 font-display text-4xl font-semibold text-[#f4f1fa] sm:text-5xl">
                  Signature Sessions
                </h2>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-[#928ea3]">
                Fixed pricing. Zero negotiation. Mistress Keysha’s domination menu and Becky’s
                dedicated services are clearly separated—or combine both in a Royal Duo.
              </p>
            </div>

            {/* Who Offers What — Instant Visual Distinction */}
            <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-[#e8b84b]/35 bg-[#13121a] p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#e8b84b]">
                    Mistress Keysha · Head Dominatrix
                  </span>
                  <span className="font-mono text-[11px] text-[#928ea3]">Gold Menu</span>
                </div>
                <h3 className="mt-1.5 font-display text-2xl font-semibold text-[#f4f1fa]">
                  Domination, Discipline &amp; Power Control
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#c9c5d8]">
                  Collar &amp; leash · Face slapping · Bondage &amp; gag · Orgasm denial · Pony
                  play · Verbal degradation · Foot worship · Impact play
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-[#f5d47a]">
                  <span className="rounded bg-[#e8b84b]/10 px-2 py-0.5">30-Minute Taste</span>
                  <span className="rounded bg-[#e8b84b]/10 px-2 py-0.5">1-Hour Curated</span>
                  <span className="rounded bg-[#e8b84b]/10 px-2 py-0.5">Puppet Training</span>
                  <span className="rounded bg-[#e8b84b]/10 px-2 py-0.5">Broken Doll</span>
                  <span className="rounded bg-[#e8b84b]/10 px-2 py-0.5">God Mode</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#f07eb0]/40 bg-[#15111b] p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f07eb0]">
                    Becky · Sensual Pet &amp; Muse
                  </span>
                  <span className="font-mono text-[11px] text-[#928ea3]">Pink Menu</span>
                </div>
                <h3 className="mt-1.5 font-display text-2xl font-semibold text-[#f4f1fa]">
                  Oral Devotion, Pet Roleplay &amp; Filmed Showcase
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#c9c5d8]">
                  Deep throat · Blowjob · Facial worship · Rimming · Catgirl &amp; pet roleplay ·
                  Sensual pet &amp; worship · Private filmed showcase · Duo companion
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-[#f7b3d1]">
                  <span className="rounded bg-[#f07eb0]/12 px-2 py-0.5">
                    Becky&apos;s Pet &amp; Catgirl
                  </span>
                  <span className="rounded bg-[#f07eb0]/12 px-2 py-0.5">Cum Dumpster</span>
                  <span className="rounded bg-[#f07eb0]/12 px-2 py-0.5">Pornstar (Filmed)</span>
                  <span className="rounded bg-[#f07eb0]/12 px-2 py-0.5">
                    Royal Duo: Keysha &amp; Becky
                  </span>
                </div>
              </div>
            </div>

            {/* Host Filter Tabs */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Filter signature sessions by host"
                className="flex flex-wrap items-center gap-1 rounded-md border border-[#232331] bg-[#111118] p-1"
              >
                {(
                  [
                    {
                      id: 'all',
                      label: `All Sessions (${PACKAGES.length})`,
                      activeClass: 'bg-[#232331] font-semibold text-[#f4f1fa]',
                    },
                    {
                      id: 'keysha',
                      label: `Mistress Keysha (${PACKAGES.filter((p) => p.host === 'keysha').length})`,
                      activeClass: 'bg-[#e8b84b] font-semibold text-[#09090d]',
                    },
                    {
                      id: 'becky',
                      label: `Becky (${PACKAGES.filter((p) => p.host === 'becky').length})`,
                      activeClass: 'bg-[#f07eb0] font-semibold text-[#09090d]',
                    },
                    {
                      id: 'duo',
                      label: `Keysha & Becky Duo (${PACKAGES.filter((p) => p.host === 'duo').length})`,
                      activeClass:
                        'bg-gradient-to-r from-[#e8b84b] to-[#f07eb0] font-semibold text-[#09090d]',
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSessionHostFilter(tab.id)}
                    className={`min-h-[36px] rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      sessionHostFilter === tab.id
                        ? tab.activeClass
                        : 'text-[#928ea3] hover:text-[#ece9f2]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filteredPackages.map((pkg) => {
                const isSelected = explicitPackageId === pkg.id;
                const isBecky = pkg.host === 'becky';
                const isDuo = pkg.host === 'duo';

                return (
                  <article
                    key={pkg.id}
                    className={`flex flex-col justify-between rounded-lg border bg-[#111118] p-6 transition-colors duration-200 ${
                      isSelected
                        ? isBecky
                          ? 'border-[#f07eb0] bg-[#16111c]'
                          : 'border-[#e8b84b] bg-[#15141c]'
                        : isBecky
                          ? 'border-[#f07eb0]/35 hover:border-[#f07eb0]'
                          : isDuo
                            ? 'border-[#e8b84b]/45 hover:border-[#f07eb0]'
                            : 'border-[#232331] hover:border-[#e8b84b]/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold uppercase tracking-[0.12em] ${
                            isBecky
                              ? 'text-[#f07eb0]'
                              : isDuo
                                ? 'text-[#f5d47a]'
                                : 'text-[#e8b84b]'
                          }`}
                        >
                          {isBecky
                            ? `Becky · ${pkg.tag}`
                            : isDuo
                              ? 'Keysha & Becky · Duo'
                              : `Mistress Keysha · ${pkg.tag}`}
                        </span>
                        <span className="font-mono tabular-nums text-[#928ea3]">
                          {pkg.defaultHours === 0.5 ? '30 min' : `${pkg.defaultHours} hr`}
                        </span>
                      </div>

                      <h3 className="mt-3 font-display text-2xl font-semibold text-[#f4f1fa]">
                        {pkg.name}
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-[#928ea3]">{pkg.desc}</p>

                      <p className="mt-4 border-t border-[#1e1e2b] pt-3.5 text-xs leading-relaxed text-[#b9b4c9]">
                        {pkg.services.join(' · ')}
                      </p>
                    </div>

                    <div className="mt-6 flex items-end justify-between gap-4 border-t border-[#1e1e2b] pt-4">
                      <div>
                        <span className="block text-[11px] text-[#928ea3]">Fixed rate</span>
                        <span className="font-mono tabular-nums text-2xl font-semibold text-[#f4f1fa]">
                          {formatMoney(pkg.price, currency)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectPackage(pkg)}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                          isSelected
                            ? isBecky
                              ? 'bg-[#f07eb0] text-[#09090d]'
                              : 'bg-[#e8b84b] text-[#09090d]'
                            : isBecky
                              ? 'border border-[#f07eb0]/65 text-[#f7b3d1] hover:bg-[#f07eb0] hover:text-[#09090d]'
                              : 'border border-[#e8b84b]/60 text-[#f5d47a] hover:bg-[#e8b84b] hover:text-[#09090d]'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Pick Time'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Public Client Booking Studio (zero Staff toggle/controls exposed) */}
        <section id="booking" className="border-t border-[#1c1c28] bg-[#0c0c12] py-16 sm:py-20 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
            <div className="mb-10 flex flex-col justify-between gap-5 border-b border-[#232331] pb-6 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-medium tracking-[0.2em] text-[#f07eb0]">
                  03. Booking Studio · Dubai
                </p>
                <h2 className="mt-2 font-display text-4xl font-semibold text-[#f4f1fa] sm:text-5xl">
                  Schedule &amp; Customize
                </h2>
              </div>

              <div className="flex items-center gap-3">
                <div
                  role="group"
                  aria-label="Display currency"
                  className="flex items-center rounded-md border border-[#232331] bg-[#111118] p-0.5"
                >
                  {(['AED', 'USD'] as const).map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => setCurrency(cur)}
                      className={`min-h-[36px] rounded px-3.5 py-1.5 font-mono text-xs font-medium transition-colors ${
                        currency === cur
                          ? 'bg-[#232331] text-[#f5d47a]'
                          : 'text-[#928ea3] hover:text-[#ece9f2]'
                      }`}
                    >
                      {cur}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
              {/* Left 8 Columns: Duration, Live Calendar, Services & Extras */}
              <div className="space-y-6 lg:col-span-8">
                {/* Step 1: Duration */}
                <div className="rounded-lg border border-[#232331] bg-[#111118] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-[#f4f1fa]">
                        01. Session Duration
                      </h3>
                      <p className="mt-0.5 text-xs text-[#928ea3]">
                        Calendar openings automatically adjust to fit consecutive hours.
                      </p>
                    </div>
                    <div className="font-mono tabular-nums text-2xl font-semibold text-[#e8b84b]">
                      {hours === 0.5 ? '30 min' : `${hours} ${hours === 1 ? 'hr' : 'hrs'}`}
                    </div>
                  </div>

                  <div className="mt-5 flex items-center gap-4">
                    <span className="font-mono text-xs text-[#928ea3]">0.5h</span>
                    <input
                      type="range"
                      aria-label="Session duration in hours"
                      min={0.5}
                      max={8}
                      step={0.5}
                      value={hours}
                      onChange={(e) => setHours(parseFloat(e.target.value))}
                      className="gold-slider flex-1"
                    />
                    <span className="font-mono text-xs text-[#928ea3]">8h</span>
                  </div>
                </div>

                {/* Step 2: Interactive Booking Calendar */}
                <div
                  id="calendar-step"
                  className="scroll-mt-24 rounded-lg border border-[#232331] bg-[#111118] p-5 sm:p-6"
                >
                  <div className="mb-5 border-b border-[#232331] pb-4">
                    <h3 className="text-base font-semibold text-[#f4f1fa]">
                      02. Select Available Date &amp; Time Slot
                    </h3>
                    <p className="mt-0.5 text-xs text-[#928ea3]">
                      Live Dubai (GST) schedule. Click any available start time to hold your{' '}
                      {hours} hr window directly.
                    </p>
                  </div>

                  <BookingCalendar
                    mode="client"
                    viewMonth={viewMonth}
                    onChangeMonth={setViewMonth}
                    availabilityDays={availabilityDays}
                    loading={loadingAvailability}
                    selectedDate={selectedDate}
                    onSelectDate={handleSelectDate}
                    selectedHour={selectedHour}
                    onSelectSlot={handleSelectSlot}
                    durationHours={hours}
                    isFlexible={isFlexible}
                    onToggleFlexible={setIsFlexible}
                  />
                </div>

                {/* Step 3: Services & Extras */}
                <div className="rounded-lg border border-[#232331] bg-[#111118] p-5 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-[#f4f1fa]">
                        03. Services &amp; Custom Extras
                      </h3>
                      <p className="mt-0.5 text-xs text-[#928ea3]">
                        Select desired dynamics and optional enhancements.
                      </p>
                    </div>
                    {(selectedServiceIds.length > 0 ||
                      selectedExtraIds.length > 0 ||
                      explicitPackageId !== null) && (
                      <button
                        type="button"
                        onClick={() => {
                          setExplicitPackageId(null);
                          setSelectedServiceIds([]);
                          setSelectedExtraIds([]);
                          setOutcall(false);
                        }}
                        className="text-xs text-[#928ea3] underline underline-offset-4 hover:text-[#e8b84b]"
                      >
                        Reset selections
                      </button>
                    )}
                  </div>

                  {/* Mistress Keysha's Services — Gold */}
                  <div className="mb-5">
                    <div className="mb-2.5 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e8b84b]">
                        Mistress Keysha · Domination &amp; Control
                      </p>
                      <span className="text-[11px] text-[#928ea3]">
                        {keyshaServices.length} services
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                      {keyshaServices.map((svc) => {
                        const checked = selectedServiceIds.includes(svc.id);
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            onClick={() => toggleService(svc.id)}
                            className={`flex min-h-[44px] items-center justify-between rounded-md border px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                              checked
                                ? 'border-[#e8b84b] bg-[#e8b84b]/10 text-[#f5d47a]'
                                : 'border-[#232331] bg-[#0d0d14] text-[#d0cce0] hover:border-[#e8b84b]/45'
                            }`}
                          >
                            <span>{svc.name}</span>
                            <span
                              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? 'border-[#e8b84b] bg-[#e8b84b] text-[#09090d]'
                                  : 'border-[#39394f]'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Becky's Services — Pink */}
                  <div className="border-t border-[#232331] pt-5">
                    <div className="mb-2.5 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#f07eb0]">
                        Becky · Oral, Pet Roleplay &amp; Filmed Muse
                      </p>
                      <span className="text-[11px] text-[#928ea3]">
                        {beckyServices.length} services
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                      {beckyServices.map((svc) => {
                        const checked = selectedServiceIds.includes(svc.id);
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            onClick={() => toggleService(svc.id)}
                            className={`flex min-h-[44px] items-center justify-between rounded-md border px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                              checked
                                ? 'border-[#f07eb0] bg-[#f07eb0]/12 text-[#f7b3d1]'
                                : 'border-[#2c2233] bg-[#0f0c14] text-[#d0cce0] hover:border-[#f07eb0]/55'
                            }`}
                          >
                            <span>{svc.name}</span>
                            <span
                              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? 'border-[#f07eb0] bg-[#f07eb0] text-[#09090d]'
                                  : 'border-[#4a3448]'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-6 border-t border-[#232331] pt-5">
                    <p className="mb-3 text-xs font-medium text-[#c9c5d8]">Optional extras</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {EXTRAS.map((ex) => {
                        const checked = selectedExtraIds.includes(ex.id);
                        return (
                          <button
                            key={ex.id}
                            type="button"
                            onClick={() => toggleExtra(ex.id)}
                            className={`flex min-h-[44px] items-center justify-between rounded-md border px-3.5 py-2.5 text-left text-xs transition-colors ${
                              checked
                                ? 'border-[#f07eb0] bg-[#f07eb0]/10 text-[#f7b3d1]'
                                : 'border-[#232331] bg-[#0d0d14] text-[#d0cce0] hover:border-[#3d3c52]'
                            }`}
                          >
                            <span className="font-medium">{ex.name}</span>
                            <span className="font-mono tabular-nums font-semibold text-[#e8b84b]">
                              +{formatMoney(ex.price, currency)}
                            </span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => setOutcall((prev) => !prev)}
                        className={`flex min-h-[44px] items-center justify-between rounded-md border px-3.5 py-2.5 text-left text-xs transition-colors ${
                          outcall
                            ? 'border-[#e8b84b] bg-[#e8b84b]/10 text-[#f5d47a]'
                            : 'border-[#232331] bg-[#0d0d14] text-[#d0cce0] hover:border-[#3d3c52]'
                        }`}
                      >
                        <span className="font-medium">Outcall — Private travel in Dubai</span>
                        <span className="font-mono tabular-nums font-semibold text-[#e8b84b]">
                          +{formatMoney(BRAND_CONFIG.outcallFee, currency)}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right 4 Columns: Sticky Live Quote */}
              <aside className="lg:sticky lg:top-24 lg:col-span-4">
                <div className="rounded-lg border border-[#e8b84b]/35 bg-[#13121b] p-6">
                  <div className="flex items-center justify-between border-b border-[#232331] pb-4">
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#f4f1fa]">
                        Your Session Quote
                      </h3>
                      <p
                        className={`mt-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${
                          activeHostLabel.tone === 'becky'
                            ? 'text-[#f07eb0]'
                            : activeHostLabel.tone === 'duo'
                              ? 'text-[#f5d47a]'
                              : 'text-[#e8b84b]'
                        }`}
                      >
                        {activeHostLabel.label}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-[#e8b84b]">
                      {currency}
                    </span>
                  </div>

                  {/* Selected Calendar Slot Callout */}
                  <div className="mt-4 flex items-start gap-2.5 border-b border-[#232331] pb-4 text-xs">
                    <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#e8b84b]" />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[#928ea3]">Appointment slot</span>
                      {isFlexible ? (
                        <span className="mt-0.5 block font-medium text-[#ece9f2]">
                          Flexible schedule (confirm on WhatsApp)
                        </span>
                      ) : selectedHour !== null ? (
                        <span className="mt-0.5 block font-mono tabular-nums font-semibold text-[#4ec98a]">
                          {formatDateDisplay(selectedDate)} · {formatTimeRange(selectedHour, hours)}
                        </span>
                      ) : (
                        <span className="mt-0.5 block text-[#e8b84b]">
                          Choose an open time slot on the calendar
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Line Items */}
                  <div className="mt-4 divide-y divide-[#232331]/80 text-xs">
                    {quote.lines.map((line) => (
                      <div
                        key={`${line.label}-${line.detail}`}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div>
                          <div className="font-medium text-[#ece9f2]">{line.label}</div>
                          <div className="text-[11px] text-[#928ea3]">{line.detail}</div>
                        </div>
                        <span className="font-mono tabular-nums font-medium text-[#ece9f2]">
                          {formatMoney(line.amountAed, currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Total */}
                  <div className="mt-4 flex items-baseline justify-between border-t border-[#232331] pt-4">
                    <span className="text-xs font-medium tracking-[0.14em] text-[#928ea3]">
                      TOTAL
                    </span>
                    <div className="text-right">
                      <span className="font-mono tabular-nums text-3xl font-semibold text-[#e8b84b]">
                        {currency === 'USD' ? '$' : ''}
                        {formatMoneyRaw(quote.totalAed, currency)}
                      </span>
                      <span className="ml-1.5 font-mono text-xs text-[#928ea3]">{currency}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setBookingModalOpen(true)}
                    className="mt-6 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-[#e8b84b] px-5 py-3 text-sm font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a]"
                  >
                    Request Booking
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <p className="mt-3.5 text-xs leading-relaxed text-[#928ea3]">
                    Instant <span className="font-mono text-[#ece9f2]">HOK</span> reference
                    generated upon submission.{' '}
                    {quote.depositRequired
                      ? `A ${formatMoney(BRAND_CONFIG.deposit, currency)} deposit locks sessions over 1 hour.`
                      : 'No deposit required for sessions of 1 hour or less.'}
                  </p>
                </div>
              </aside>
            </div>
          </div>
        </section>

        <FaqSection
          onOpenBooking={() => scrollToSection('booking')}
          onOpenPolicy={setActivePolicy}
          onSecretStaffGesture={onOpenStaffRoute}
        />

        <section
          aria-labelledby="support-heading"
          className="border-t border-[#1c1c28] bg-[#0d0d14] py-14 sm:py-16"
        >
          <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[1fr_auto] lg:items-center lg:px-10">
            <div>
              <p className="text-xs font-medium tracking-[0.2em] text-[#f07eb0]">Private support</p>
              <h2 id="support-heading" className="mt-2 font-display text-3xl font-semibold text-[#f4f1fa]">
                Questions before you book?
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#928ea3]">
                Use the official business channels for a human reply, availability questions, or help
                choosing between Keysha, Becky, and Duo. These links open a manual conversation only;
                no message is sent automatically by House of Keysha.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href={BUSINESS_CONTACTS.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#4ec98a]/60 px-4 py-2.5 text-sm font-semibold text-[#8ce0b0] transition-colors hover:bg-[#4ec98a]/10"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
              <a
                href={BUSINESS_CONTACTS.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#79bff2]/60 px-4 py-2.5 text-sm font-semibold text-[#a9d8ff] transition-colors hover:bg-[#79bff2]/10"
              >
                <Send className="h-4 w-4" />
                Telegram
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Compact Sticky Mobile Book Now Bar (md:hidden, h-14 — keeps total sticky height <= 15% on mobile) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#232331] bg-[#0d0d14]/95 px-4 py-2 backdrop-blur-md md:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="block truncate text-[11px] text-[#928ea3]">
              {quote.matchedPackage?.name ?? 'Custom Session'} · {hours} hr
            </span>
            <span className="font-mono tabular-nums text-sm font-semibold text-[#e8b84b]">
              {formatMoney(quote.totalAed, currency)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setBookingModalOpen(true)}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md bg-[#e8b84b] px-5 py-2 text-xs font-semibold text-[#09090d] whitespace-nowrap transition-colors active:scale-[0.98]"
          >
            Book Now
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Modals */}
      <BookingModal
        open={bookingModalOpen}
        onClose={() => setBookingModalOpen(false)}
        quote={quote}
        activeHost={activeHostLabel.tone}
        explicitPackageId={explicitPackageId}
        selectedServiceIds={selectedServiceIds}
        selectedExtraIds={selectedExtraIds}
        currency={currency}
        whatsappNumber={publicSettings.whatsappNumber}
        viewMonth={viewMonth}
        onChangeMonth={setViewMonth}
        availabilityDays={availabilityDays}
        loadingAvailability={loadingAvailability}
        selectedDate={selectedDate}
        onSelectDate={handleSelectDate}
        selectedHour={selectedHour}
        onSelectSlot={handleSelectSlot}
        isFlexible={isFlexible}
        onToggleFlexible={setIsFlexible}
        onBookingCreated={() => void loadAvailability(viewMonth)}
        onOpenPolicy={setActivePolicy}
        onToast={showToast}
      />

      <LegalPolicyModal
        activeKey={activePolicy}
        onSelectKey={setActivePolicy}
        onClose={() => setActivePolicy(null)}
      />

      {/* Context-Aware Multi-Turn Gemini Concierge */}
      <ConciergeChat context={conciergeContext} />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 md:bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-md border px-5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
            toast.err
              ? 'border-[#e05561]/60 bg-[#1a1116]/95 text-[#f4a5ad]'
              : 'border-[#e8b84b]/50 bg-[#16161f]/95 text-[#f4f1fa]'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
