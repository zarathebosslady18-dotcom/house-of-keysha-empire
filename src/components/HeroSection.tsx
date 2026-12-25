import { useState } from 'react';
import { ArrowDownRight } from 'lucide-react';
import { HERO_MEDIA } from '../lib/media';

interface HeroSectionProps {
  onReserveClick: () => void;
  openSlotsToday: number | null;
}

export function HeroSection({ onReserveClick, openSlotsToday }: HeroSectionProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <section
      id="top"
      className="relative flex min-h-[92vh] items-end overflow-hidden pt-24 pb-16 lg:pb-24"
    >
      {/* Full-bleed 16:9 penthouse visual with measured dark contrast scrim */}
      <div className="absolute inset-0 z-0">
        {!imgError ? (
          <img
            src={HERO_MEDIA.src}
            alt={HERO_MEDIA.caption}
            sizes="100vw"
            decoding="async"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#16131c] via-[#0d0d14] to-[#09090d]" />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09090d] via-[#09090d]/70 to-[#09090d]/45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#09090d]/90 via-[#09090d]/45 to-transparent"
        />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 lg:px-10">
        <div className="max-w-2xl">
          <p className="mb-5 text-xs font-medium tracking-[0.22em] text-[#e8b84b]">
            Dubai · Private Sessions · Fixed Pricing · Absolute Discretion
          </p>

          <h1 className="font-display text-5xl font-semibold leading-[1.03] tracking-tight text-[#f4f1fa] sm:text-6xl lg:text-[4.5rem]">
            Luxury.
            <br />
            <span className="text-[#e8b84b]">Absolute Control.</span>
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#c9c5d8] sm:text-lg">
            Mistress Keysha — Dubai’s most exclusive Ebony Dominatrix. Browse fixed signature
            experiences, inspect real-time availability on the booking calendar, and lock your
            private appointment in minutes.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={onReserveClick}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#e8b84b] px-7 py-3.5 text-sm font-semibold text-[#09090d] whitespace-nowrap transition-all duration-150 hover:bg-[#f5d47a] active:scale-[0.98]"
            >
              Reserve a Session
              <ArrowDownRight className="h-4 w-4" />
            </button>

            <a
              href="#gallery"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-[#ece9f2] underline decoration-[#f07eb0]/65 underline-offset-8 transition-colors hover:text-[#f5d47a] whitespace-nowrap"
            >
              View the Empire
            </a>
          </div>

          <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-[#232331]/90 pt-6 text-xs text-[#a5a0b5]">
            <span className="font-mono tabular-nums text-[#ece9f2]">
              12:00 – 23:00 GST
              <span className="ml-2 font-sans text-[#928ea3]">Daily booking hours</span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#39394f]">
              /
            </span>
            <span className="font-mono tabular-nums text-[#ece9f2]">
              500 AED
              <span className="ml-2 font-sans text-[#928ea3]">Deposit for sessions over 1 hr</span>
            </span>
            {openSlotsToday !== null && (
              <>
                <span aria-hidden="true" className="hidden sm:inline text-[#39394f]">
                  /
                </span>
                <span className="font-mono tabular-nums text-[#4ec98a]">
                  {openSlotsToday} open {openSlotsToday === 1 ? 'slot' : 'slots'}
                  <span className="ml-2 font-sans text-[#928ea3]">available today</span>
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
