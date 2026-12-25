import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

const AGE_STORAGE_KEY = 'hok_age_verified_v1';

export function AgeGateModal() {
  const [verified, setVerified] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(AGE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [declined, setDeclined] = useState(false);

  if (verified) return null;

  const handleConfirm = () => {
    try {
      sessionStorage.setItem(AGE_STORAGE_KEY, 'true');
    } catch {
      // ignore storage issues
    }
    setVerified(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-gate-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#06060a]/96 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-xl border border-[#e8b84b]/35 bg-[#111118] p-7 text-center sm:p-9">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-lg border border-[#e8b84b]/35 bg-[#e8b84b]/10 text-[#e8b84b]">
          <ShieldCheck className="h-5 w-5" />
        </div>

        <p className="mt-5 text-xs font-medium tracking-[0.22em] text-[#f07eb0]">
          18+ Adults Only · Discreet Entry
        </p>
        <h2
          id="age-gate-title"
          className="mt-2 font-display text-3xl font-semibold text-[#f4f1fa] sm:text-4xl"
        >
          Age Confirmation Required
        </h2>

        {declined ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm leading-relaxed text-[#928ea3]">
              Access to House of Keysha Empire is strictly restricted to consenting adults aged 18
              or older (21+ where required by local jurisdiction). You may close this browser tab
              now.
            </p>
            <button
              type="button"
              onClick={() => setDeclined(false)}
              className="text-xs text-[#e8b84b] underline underline-offset-4 hover:text-[#f5d47a]"
            >
              Return to verification
            </button>
          </div>
        ) : (
          <>
            <p className="mt-4 text-sm leading-relaxed text-[#a8a3b8]">
              This private luxury lifestyle website contains adult themes intended exclusively for
              consenting adults aged 18 years or older. By entering, you confirm you meet the legal
              age of majority in your jurisdiction and respect strict client confidentiality.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setDeclined(true)}
                className="flex-1 rounded-md border border-[#232331] px-4 py-3 text-xs font-medium text-[#928ea3] transition-colors hover:border-[#39394f] hover:text-[#ece9f2]"
              >
                Leave Site
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-[1.5] rounded-md bg-[#e8b84b] px-5 py-3 text-xs font-semibold tracking-wide text-[#09090d] transition-colors hover:bg-[#f5d47a]"
              >
                I am 18+ · Enter
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
