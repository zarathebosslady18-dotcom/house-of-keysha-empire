import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowLeft, Lock, LogIn, LogOut, ShieldAlert } from 'lucide-react';
import { resolveClientEnvironment } from '../lib/envConfig';
import { auth, googleProvider } from '../lib/firebase';
import {
  checkIsAuthorizedStaff,
  fetchMonthAvailabilityFirestore,
  fetchPublicSettingsFirestore,
  subscribeStaffBookings,
} from '../lib/firestoreBookings';
import {
  BRAND_CONFIG,
  BookingRequest,
  CurrencyCode,
  DayAvailability,
  PublicSettings,
  toDateKey,
} from '../shared/catalog';
import { StaffConsole } from './StaffConsole';

interface StaffPortalProps {
  onNavigateHome: () => void;
  onToast: (message: string, isError?: boolean) => void;
}

export function StaffPortal({ onNavigateHome, onToast }: StaffPortalProps) {
  const appEnv = useMemo(() => resolveClientEnvironment(), []);
  const isStaging = appEnv === 'staging';
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authCheckingRole, setAuthCheckingRole] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [currency, setCurrency] = useState<CurrencyCode>('AED');
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [settings, setSettings] = useState<PublicSettings>({
    whatsappNumber: '',
    businessLabel: BRAND_CONFIG.brand,
  });

  const initialDate = useMemo(() => toDateKey(new Date()), []);
  const [viewMonth, setViewMonth] = useState<string>(() => initialDate.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [availabilityDays, setAvailabilityDays] = useState<Record<string, DayAvailability>>({});
  const [loadingAvailability, setLoadingAvailability] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (!nextUser) {
        setIsAuthorized(false);
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }
      setAuthCheckingRole(true);
      try {
        const res = await checkIsAuthorizedStaff(nextUser);
        setIsAuthorized(res.authorized);
        setIsAdmin(res.isAdmin);
      } catch {
        setIsAuthorized(false);
        setIsAdmin(false);
      } finally {
        setAuthCheckingRole(false);
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const refreshAvailability = useCallback(async () => {
    setLoadingAvailability(true);
    try {
      const days = await fetchMonthAvailabilityFirestore(viewMonth);
      setAvailabilityDays(days);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load calendar availability.', true);
    } finally {
      setLoadingAvailability(false);
    }
  }, [viewMonth, onToast]);

  // Only subscribe to Firestore staff data AFTER auth is verified and authorized
  useEffect(() => {
    if (!authReady || !user || !isAuthorized) return;
    setLoadingBookings(true);

    fetchPublicSettingsFirestore().then(setSettings);
    void refreshAvailability();

    const unsub = subscribeStaffBookings(
      (list) => {
        setBookings(list);
        setLoadingBookings(false);
      },
      (errMsg) => {
        setLoadingBookings(false);
        onToast(errMsg, true);
      }
    );
    return unsub;
  }, [authReady, user, isAuthorized, refreshAvailability, onToast]);

  useEffect(() => {
    if (!authReady || !user || !isAuthorized) return;
    void refreshAvailability();
  }, [viewMonth, authReady, user, isAuthorized, refreshAvailability]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setBookings([]);
    onToast('Signed out of Staff Portal.');
  };

  if (!authReady || authCheckingRole) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090d] p-6 text-[#ece9f2]">
        <div className="text-center">
          <p className="font-display text-2xl text-[#e8b84b]">HOUSE OF KEYSHA</p>
          <p className="mt-2 text-xs text-[#928ea3]">Verifying staff credentials...</p>
        </div>
      </div>
    );
  }

  // Gate 1: Unauthenticated Sign-In Screen
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090d] p-4 text-[#ece9f2]">
        <div className="w-full max-w-md rounded-xl border border-[#232331] bg-[#111118] p-7 sm:p-9">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#e8b84b]/35 bg-[#e8b84b]/10 text-[#e8b84b]">
              <Lock className="h-5 w-5" />
            </div>
            {isStaging && (
              <span className="rounded border border-[#f07eb0]/50 bg-[#f07eb0]/12 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#f7b3d1]">
                Staging Environment
              </span>
            )}
          </div>
          <p className="mt-5 text-xs font-medium tracking-[0.2em] text-[#f07eb0]">
            Protected Operations Portal
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#f4f1fa]">
            Staff Sign-In
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#928ea3]">
            Access to private client bookings, calendar blocks, and WhatsApp settings requires
            verified Firebase staff authentication.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-md border border-[#e05561]/45 bg-[#e05561]/10 px-3.5 py-2.5 text-xs text-[#f4a5ad]"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleSignIn}
            className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-[#e8b84b] px-5 py-3 text-sm font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a] disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>

          <button
            type="button"
            onClick={onNavigateHome}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 py-2 text-xs text-[#928ea3] hover:text-[#ece9f2]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Public Site
          </button>
        </div>
      </div>
    );
  }

  // Gate 2: Authenticated User Without Staff Role
  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090d] p-4 text-[#ece9f2]">
        <div className="w-full max-w-md rounded-xl border border-[#e05561]/35 bg-[#111118] p-7 text-center sm:p-9">
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#e05561]/40 bg-[#e05561]/10 text-[#e05561]">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-display text-3xl font-semibold text-[#f4f1fa]">
            Access Restricted
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#928ea3]">
            The account <span className="text-[#ece9f2]">{user.email}</span> is not authorized for
            the House of Keysha staff console.
          </p>
          <p className="mt-2 font-mono text-[11px] text-[#7c788e]">UID: {user.uid}</p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-md border border-[#232331] px-4 py-2 text-xs font-medium text-[#ece9f2] hover:border-[#e8b84b]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-md bg-[#e8b84b] px-4 py-2 text-xs font-semibold text-[#09090d]"
            >
              Public Site
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authorized Staff Workspace
  return (
    <div className="min-h-screen bg-[#09090d] text-[#ece9f2]">
      <header className="sticky top-0 z-40 border-b border-[#232331] bg-[#09090d]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-lg sm:text-xl font-semibold tracking-[0.14em] text-[#e8b84b] whitespace-nowrap">
              HOUSE OF KEYSHA
            </span>
            <span className="hidden sm:inline text-xs text-[#928ea3]">
              / Staff Operations ({isAdmin ? 'Admin' : 'Staff'})
            </span>
            {isStaging && (
              <span className="rounded border border-[#f07eb0]/50 bg-[#f07eb0]/12 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f7b3d1]">
                Staging
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div
              role="group"
              aria-label="Currency"
              className="flex items-center rounded-md border border-[#232331] bg-[#111118] p-0.5"
            >
              {(['AED', 'USD'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={`rounded px-2.5 py-1 font-mono text-xs font-medium ${
                    currency === cur ? 'bg-[#232331] text-[#f5d47a]' : 'text-[#928ea3]'
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onNavigateHome}
              className="hidden sm:inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#232331] px-3 py-1.5 text-xs text-[#c8c4d6] hover:border-[#e8b84b]"
            >
              Public Site
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#232331] px-3 py-1.5 text-xs text-[#ece9f2] hover:border-[#e05561] hover:text-[#f4a5ad]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
        <StaffConsole
          user={user}
          isAdmin={isAdmin}
          bookings={bookings}
          loading={loadingBookings}
          currency={currency}
          settings={settings}
          onSettingsUpdated={setSettings}
          viewMonth={viewMonth}
          onChangeMonth={setViewMonth}
          availabilityDays={availabilityDays}
          loadingAvailability={loadingAvailability}
          selectedDate={selectedDate}
          onSelectDate={(d) => {
            setSelectedDate(d);
            const targetMonth = d.slice(0, 7);
            if (targetMonth !== viewMonth) setViewMonth(targetMonth);
          }}
          onRefreshAvailability={refreshAvailability}
          onToast={onToast}
        />
      </main>
    </div>
  );
}
