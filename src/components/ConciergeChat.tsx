import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, RotateCcw, Send, X } from 'lucide-react';
import {
  BookingContextSnapshot,
  ChatMessage,
  formatDateDisplay,
  formatMoney,
  formatTimeRange,
} from '../shared/catalog';
import { sendConciergeMessage } from '../lib/api';

const STORAGE_KEY = 'hok_concierge_history_v1';

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'model',
  text: 'Welcome to House of Keysha. I can help you compare signature sessions, check live calendar openings in Dubai, or review your current quote and deposit policy.',
  timestamp: new Date().toISOString(),
};

const QUICK_PROMPTS = [
  'What slots are open on my selected day?',
  'Summarize my current quote',
  'How does the 500 AED deposit work?',
  'Which session suits a first-time client?',
];

interface ConciergeChatProps {
  context: BookingContextSnapshot;
}

export function ConciergeChat({ context }: ConciergeChatProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [WELCOME_MESSAGE];
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-24)));
    } catch {
      // ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, sending, open]);

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };

    const priorHistory = messages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const { reply } = await sendConciergeMessage({
        message: trimmed,
        history: priorHistory,
        context,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: reply,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Unable to reach the concierge.';
      setErrorMsg(detail);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  const handleClear = () => {
    setMessages([WELCOME_MESSAGE]);
    setErrorMsg(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const slotLabel =
    context.selectedDate && context.selectedHour !== null
      ? `${formatDateDisplay(context.selectedDate)} · ${formatTimeRange(
          context.selectedHour,
          context.hours
        )}`
      : context.selectedDate
        ? `${formatDateDisplay(context.selectedDate)} · Slot open`
        : 'Flexible time';

  return (
    <>
      {/* Compact bottom-right trigger positioned cleanly above mobile sticky Book Now bar */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Private Concierge chat"
          className="fixed right-4 bottom-20 md:right-5 md:bottom-5 z-40 inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#f07eb0]/55 bg-[#111118]/95 px-4 py-2.5 text-xs font-semibold tracking-wide text-[#f5d47a] shadow-lg backdrop-blur-md transition-all duration-150 hover:border-[#e8b84b] hover:bg-[#191824] active:scale-[0.98]"
        >
          <MessageSquare className="h-4 w-4 text-[#f07eb0]" />
          <span>Concierge</span>
        </button>
      )}

      {/* Slide-over Context-Aware Concierge Drawer */}
      {open && (
        <aside
          role="dialog"
          aria-label="House of Keysha Private Concierge"
          className="fixed right-3 bottom-20 md:right-4 md:bottom-4 z-50 flex h-[min(560px,76vh)] w-[min(400px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border border-[#232331] bg-[#111118] shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#232331] bg-[#0d0d14] px-4 py-3.5">
            <div>
              <h3 className="font-display text-lg font-semibold leading-none text-[#f4f1fa]">
                Private Concierge
              </h3>
              <p className="mt-1 text-[11px] text-[#928ea3]">
                Aware of your live quote & calendar
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleClear}
                title="Reset conversation"
                aria-label="Clear chat history"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#232331] text-[#928ea3] transition-colors hover:border-[#e8b84b] hover:text-[#ece9f2]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close concierge"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#232331] text-[#928ea3] transition-colors hover:border-[#e8b84b] hover:text-[#ece9f2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Live Session Context Bar */}
          <div className="border-b border-[#232331] bg-[#14141d] px-4 py-2 text-[11px] text-[#a5a0b5]">
            <span className="font-medium text-[#ece9f2]">
              {context.activePackageName || 'Custom Session'}
            </span>
            <span aria-hidden="true" className="mx-1.5 text-[#3e3b4f]">
              ·
            </span>
            <span className="font-mono tabular-nums text-[#e8b84b]">
              {formatMoney(context.totalAed, context.currency)}
            </span>
            <span aria-hidden="true" className="mx-1.5 text-[#3e3b4f]">
              ·
            </span>
            <span className="font-mono tabular-nums">{slotLabel}</span>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3.5 overflow-y-auto p-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[86%] whitespace-pre-line rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#e8b84b] font-medium text-[#09090d]'
                      : 'border border-[#232331] bg-[#16161f] text-[#e4e0ef]'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-lg border border-[#232331] bg-[#16161f] px-3.5 py-2.5 text-xs text-[#928ea3]">
                  Checking schedule & composing reply...
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-md border border-[#e05561]/45 bg-[#e05561]/10 px-3 py-2 text-xs text-[#f4a5ad]">
                {errorMsg}
              </div>
            )}

            {messages.length <= 2 && !sending && (
              <div className="pt-2">
                <p className="mb-2 text-[11px] text-[#928ea3]">Suggested questions</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendPrompt(q)}
                      className="rounded-md border border-[#232331] bg-[#0d0d14] px-2.5 py-1.5 text-left text-[11px] text-[#c8c4d6] transition-colors hover:border-[#e8b84b]/70 hover:text-[#f5d47a]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="border-t border-[#232331] bg-[#0d0d14] p-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about availability, pricing, or sessions..."
                className="flex-1 rounded-md border border-[#232331] bg-[#111118] px-3 py-2 text-xs text-[#ece9f2] placeholder:text-[#5c586e] focus:border-[#e8b84b] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#e8b84b] text-[#09090d] transition-colors hover:bg-[#f5d47a] disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </aside>
      )}
    </>
  );
}
