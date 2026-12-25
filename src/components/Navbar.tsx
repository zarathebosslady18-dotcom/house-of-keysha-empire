import { useState } from 'react';
import { Menu, X } from 'lucide-react';

interface NavbarProps {
  onBookNow: () => void;
}

const NAV_LINKS = [
  { href: '#gallery', label: 'Gallery' },
  { href: '#sessions', label: 'Sessions' },
  { href: '#booking', label: 'Book' },
  { href: '#faq', label: 'FAQ' },
];

export function Navbar({ onBookNow }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="fixed top-0 inset-x-0 z-40 border-b border-[#232331] bg-[#09090d]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-10">
        {/* Zone 1: Single-element Brand Wordmark */}
        <a
          href="#top"
          className="font-display text-lg sm:text-xl font-semibold tracking-[0.14em] text-[#e8b84b] whitespace-nowrap shrink-0 transition-colors hover:text-[#f5d47a]"
        >
          HOUSE OF KEYSHA
        </a>

        {/* Zone 2: Clean single-line text navigation */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-8 text-sm font-medium text-[#c8c4d6]"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#f5d47a] hover:underline hover:underline-offset-8 hover:decoration-[#f07eb0]/70"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: Single primary CTA + Mobile Hamburger Trigger */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onBookNow}
            className="hidden md:inline-flex items-center justify-center rounded-md bg-[#e8b84b] px-5 py-2 text-xs font-semibold tracking-wide text-[#09090d] whitespace-nowrap shrink-0 transition-all duration-150 hover:bg-[#f5d47a] active:scale-[0.98]"
          >
            Book Now
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-[#232331] text-[#ece9f2] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="border-t border-[#232331] bg-[#0d0d14] px-5 py-4 md:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center text-sm font-medium text-[#ece9f2] transition-colors hover:text-[#e8b84b]"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onBookNow();
              }}
              className="mt-2 min-h-[44px] w-full rounded-md bg-[#e8b84b] px-5 py-2.5 text-sm font-semibold text-[#09090d]"
            >
              Book Now
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
