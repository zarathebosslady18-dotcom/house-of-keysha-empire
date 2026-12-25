import { useEffect } from 'react';
import { X } from 'lucide-react';

export type PolicyKey = 'privacy' | 'terms' | 'deposit' | 'cancellation' | 'consent';

interface PolicyDoc {
  key: PolicyKey;
  title: string;
  summary: string;
  points: string[];
}

export const POLICY_DOCS: PolicyDoc[] = [
  {
    key: 'privacy',
    title: 'Privacy Policy',
    summary: 'Strict confidentiality and zero third-party disclosure of private inquiries.',
    points: [
      'Booking details (name or handle, WhatsApp number, preferred schedule, and session notes) are transmitted securely and stored exclusively in private, staff-restricted Firestore records.',
      'Public calendar availability never exposes client names, contact numbers, or private notes — only anonymous hour occupancy.',
      'We never sell, rent, or link client contact information to public profiles or marketing lists.',
      'Clients may request deletion of historical booking records at any time directly through our official WhatsApp Business line.',
    ],
  },
  {
    key: 'terms',
    title: 'Terms of Service',
    summary: 'Clear expectations, fixed pricing, and respectful conduct for all appointments.',
    points: [
      'All clients must be at least 18 years of age (or the age of majority in their jurisdiction) and provide truthful verification when requested.',
      'Every listed package, hourly rate, extra, and outcall fee is strictly fixed. Negotiation or last-minute discounting is not accepted.',
      'Submission of a booking request generates a reference and holds the requested window temporarily; appointments are finalized only upon staff confirmation.',
      'House of Keysha reserves the absolute right to decline or terminate any appointment without refund if boundaries, safety rules, or respectful conduct are violated.',
    ],
  },
  {
    key: 'deposit',
    title: 'Deposit Policy',
    summary: '500 AED deposit locks calendar time for sessions longer than 1 hour.',
    points: [
      'Sessions longer than 1 hour require a non-negotiable 500 AED deposit to confirm and lock your time on the Dubai calendar.',
      'Deposits are deducted in full from your remaining balance due upon arrival.',
      'Unconfirmed requests without a timely deposit may be released back to the calendar after review.',
      'Payment instructions are shared privately only via our official WhatsApp Business channel.',
    ],
  },
  {
    key: 'cancellation',
    title: 'Cancellation & Rescheduling Policy',
    summary: 'Notice windows protecting private suite preparation and reserved hours.',
    points: [
      'Rescheduling requests made at least 24 hours prior to your appointment allow a one-time transfer of your deposit to a new open slot within 14 days.',
      'Cancellations made with less than 24 hours notice or no-shows forfeit the 500 AED deposit to cover suite reservation and preparation costs.',
      'If House of Keysha must reschedule due to unforeseen circumstances, your deposit is refunded in full or applied to your preferred priority slot.',
      'Arrivals more than 15 minutes late without advance notice may reduce session duration or require rescheduling.',
    ],
  },
  {
    key: 'consent',
    title: 'Consent, Boundaries & Safety Protocol',
    summary: 'Mutual enthusiastic consent, clear safewords, and impeccable hygiene standards.',
    points: [
      'Every dynamic is strictly consensual between verified adults. Hard limits, soft limits, and safewords are established clearly prior to beginning.',
      'A safeword or clear verbal stop halts activity immediately without question, followed by calm aftercare.',
      'No intoxication, illegal substances, or unauthorized recording devices are permitted during private appointments.',
      'Filmed sessions require explicit mutual written/recorded consent beforehand, and private suite hygiene is rigorously maintained between every appointment.',
    ],
  },
];

interface LegalPolicyModalProps {
  activeKey: PolicyKey | null;
  onSelectKey: (key: PolicyKey) => void;
  onClose: () => void;
}

export function LegalPolicyModal({ activeKey, onSelectKey, onClose }: LegalPolicyModalProps) {
  useEffect(() => {
    if (!activeKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeKey, onClose]);

  if (!activeKey) return null;
  const activeDoc = POLICY_DOCS.find((p) => p.key === activeKey) ?? POLICY_DOCS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#050509]/88 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto w-full max-w-2xl rounded-xl border border-[#232331] bg-[#111118] p-6 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#232331] pb-4">
          <div>
            <p className="text-xs font-medium tracking-[0.18em] text-[#f07eb0]">
              House Policies &amp; Safety
            </p>
            <h2
              id="policy-modal-title"
              className="mt-1 font-display text-3xl font-semibold text-[#f4f1fa]"
            >
              {activeDoc.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close policy dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#232331] text-[#928ea3] transition-colors hover:border-[#e8b84b] hover:text-[#ece9f2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Policy switcher tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5 border-b border-[#232331] pb-4">
          {POLICY_DOCS.map((doc) => (
            <button
              key={doc.key}
              type="button"
              onClick={() => onSelectKey(doc.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                doc.key === activeDoc.key
                  ? 'bg-[#e8b84b] font-semibold text-[#09090d]'
                  : 'border border-[#232331] bg-[#0d0d14] text-[#928ea3] hover:text-[#ece9f2]'
              }`}
            >
              {doc.title.replace(' & Rescheduling', '').replace(', Boundaries & Safety Protocol', ' & Safety')}
            </button>
          ))}
        </div>

        <p className="mt-5 text-sm font-medium text-[#e8b84b]">{activeDoc.summary}</p>

        <ul className="mt-4 space-y-3 text-sm leading-relaxed text-[#c9c5d8]">
          {activeDoc.points.map((pt, idx) => (
            <li key={idx} className="flex gap-3">
              <span className="font-mono text-xs text-[#f07eb0] pt-0.5">
                0{idx + 1}.
              </span>
              <span>{pt}</span>
            </li>
          ))}
        </ul>

        <div className="mt-7 flex justify-end border-t border-[#232331] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-[#e8b84b] px-5 py-2 text-xs font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a]"
          >
            Understood
          </button>
        </div>
      </div>
    </div>
  );
}
