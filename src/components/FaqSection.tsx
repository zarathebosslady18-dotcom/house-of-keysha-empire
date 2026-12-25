import { useRef, useState } from 'react';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import { FAQ_ITEMS } from '../shared/catalog';
import { POLICY_DOCS, type PolicyKey } from './LegalPolicies';

interface FaqSectionProps {
  onOpenBooking: () => void;
  onOpenPolicy: (key: PolicyKey) => void;
  onSecretStaffGesture?: () => void;
}

export function FaqSection({
  onOpenBooking,
  onOpenPolicy,
  onSecretStaffGesture,
}: FaqSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const tapStateRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });

  const handleFooterWordmarkTap = () => {
    if (!onSecretStaffGesture) return;
    const now = Date.now();
    const withinWindow = now - tapStateRef.current.lastTap < 1500;
    const nextCount = withinWindow ? tapStateRef.current.count + 1 : 1;
    tapStateRef.current = { count: nextCount, lastTap: now };
    if (nextCount >= 5) {
      tapStateRef.current = { count: 0, lastTap: 0 };
      onSecretStaffGesture();
    }
  };

  return (
    <>
      <section id="faq" className="border-t border-[#1c1c28] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-10">
          <div className="mb-12 text-center">
            <p className="text-xs font-medium tracking-[0.2em] text-[#f07eb0]">
              04. Protocol &amp; Discretion
            </p>
            <h2 className="mt-2 font-display text-4xl font-semibold text-[#f4f1fa] sm:text-5xl">
              Questions Answered
            </h2>
            <p className="mt-3 text-sm text-[#928ea3]">
              Everything you should know prior to requesting an appointment.
            </p>
          </div>

          <div className="divide-y divide-[#232331] border-y border-[#232331]">
            {FAQ_ITEMS.map((item, index) => {
              const isOpen = openIndex === index;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : index)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 py-4 text-left text-base font-medium text-[#ece9f2] transition-colors hover:text-[#f5d47a]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#e8b84b] transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-5 pr-8 text-sm leading-relaxed text-[#928ea3]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Policies & Consent Safety Strip */}
          <div className="mt-12 rounded-lg border border-[#232331] bg-[#111118] p-6">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#f07eb0]" />
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#f4f1fa]">
                  Discretion, Consent &amp; House Policies
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#928ea3]">
                  Review our full privacy commitment, deposit structure, cancellation windows, and
                  mutual consent &amp; safeword standards prior to booking.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {POLICY_DOCS.map((doc) => (
                    <button
                      key={doc.key}
                      type="button"
                      onClick={() => onOpenPolicy(doc.key)}
                      className="min-h-[38px] rounded-md border border-[#232331] bg-[#0d0d14] px-3.5 py-1.5 text-xs font-medium text-[#d7d3e3] transition-colors hover:border-[#e8b84b] hover:text-[#f5d47a]"
                    >
                      {doc.title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final Conversion Block */}
      <section className="border-t border-[#1c1c28] bg-[#0e0d15] py-16 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-10">
          <h2 className="font-display text-4xl font-semibold text-[#f4f1fa] sm:text-5xl">
            Your Session Awaits
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#928ea3]">
            Select an open slot on the live Dubai booking calendar. Fixed rates, private
            verification, and total discretion.
          </p>
          <button
            type="button"
            onClick={onOpenBooking}
            className="mt-8 inline-flex min-h-[48px] items-center justify-center rounded-md bg-[#e8b84b] px-9 py-3.5 text-sm font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a]"
          >
            Open Booking Calendar
          </button>
        </div>
      </section>

      {/* Quiet Footer (zero staff links exposed publicly) */}
      <footer className="border-t border-[#1c1c28] pb-24 pt-10 md:pb-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
            <span
              onClick={handleFooterWordmarkTap}
              className="select-none font-display text-sm tracking-[0.16em] text-[#e8b84b]"
            >
              HOUSE OF KEYSHA EMPIRE
            </span>
            <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-[#928ea3]">
              <button type="button" onClick={() => onOpenPolicy('privacy')} className="hover:text-[#ece9f2]">
                Privacy
              </button>
              <button type="button" onClick={() => onOpenPolicy('terms')} className="hover:text-[#ece9f2]">
                Terms
              </button>
              <button type="button" onClick={() => onOpenPolicy('deposit')} className="hover:text-[#ece9f2]">
                Deposit Policy
              </button>
              <button type="button" onClick={() => onOpenPolicy('cancellation')} className="hover:text-[#ece9f2]">
                Cancellation
              </button>
              <button type="button" onClick={() => onOpenPolicy('consent')} className="hover:text-[#f07eb0]">
                Consent &amp; Safety
              </button>
            </div>
            <span className="text-xs text-[#7c788e]">Dubai, UAE · 18+ Private Appointments</span>
          </div>
        </div>
      </footer>
    </>
  );
}
