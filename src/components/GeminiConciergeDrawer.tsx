import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X, Zap } from 'lucide-react';
import type { ChatMessage } from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';

interface GeminiConciergeDrawerProps {
  cartSummary: string;
  open?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
}

const STARTER_PROMPTS = [
  'How long does delivery take for made-to-order gifts?',
  'What is your return and refund policy?',
  'Can I pay cash on delivery?',
];

export function GeminiConciergeDrawer({
  cartSummary,
  open: controlledOpen,
  onOpenChange,
}: GeminiConciergeDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const [fastMode, setFastMode] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Namaste! I’m Handicraft’s customer helpline. Ask about products, delivery, payments, returns, or choosing a gift. I’ll use the store details we have and let you know when something needs a human answer.',
      timestamp: 'Now',
    },
  ]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInternalOpen(false);
        onOpenChange?.(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await apiFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          fastMode,
          cartContext: cartSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not reach the helpline right now.');
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply,
          modelUsed: data.modelUsed,
          timestamp: new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } catch {
      setError('Connection problem while talking to the helpline. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Handicraft Customer Helpline"
          className="fixed bottom-4 right-4 z-40 inline-flex items-center justify-center gap-2 p-3 sm:px-3.5 sm:py-2.5 text-xs font-semibold bg-[#211B2E] dark:bg-[#5E43A6] text-white rounded-full shadow-lg hover:bg-[#5E43A6] dark:hover:bg-[#7A5CD6] transition-colors cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Customer Help</span>
        </button>
      )}

      {open && (
        <aside
          className="fixed bottom-4 right-4 z-50 w-[380px] max-w-[calc(100vw-2rem)] h-[540px] max-h-[calc(100vh-5rem)] bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#362C4F] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="false"
          aria-label="Handicraft Customer Helpline"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-[#F3EFFA] dark:bg-[#241D35] border-b border-[#E5DEF0] dark:border-[#362C4F] flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                Handicraft Customer Helpline
              </h2>
              <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">
                {fastMode ? 'Short, quick answers' : 'Products, delivery & support'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFastMode((v) => !v)}
                aria-label="Toggle quick response mode"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                  fastMode
                    ? 'bg-[#5E43A6] text-white border-[#5E43A6]'
                    : 'bg-white dark:bg-[#1A1527] text-[#5A5268] dark:text-[#C7BDD9] border-[#E5DEF0] dark:border-[#3A3054]'
                }`}
              >
                <Zap className="w-3 h-3" />
                Quick
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Customer Helpline"
                className="p-1.5 text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white rounded-lg hover:bg-white dark:hover:bg-[#32294A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FBF9FD] dark:bg-[#120E1D]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#5E43A6] text-white'
                      : 'bg-white dark:bg-[#1E182E] border border-[#E5DEF0] dark:border-[#32294A] text-[#211B2E] dark:text-[#F5F1FC]'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="text-[10px] text-[#8E859E] mt-1 px-1">{msg.timestamp}</span>
              </div>
            ))}

            {messages.length === 1 && (
              <div className="space-y-1.5 pt-2">
                <p className="text-[11px] font-medium text-[#5A5268] dark:text-[#BFB5D4]">
                  Tap any question to ask:
                </p>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="block w-full text-left text-xs text-[#211B2E] dark:text-[#F5F1FC] bg-white dark:bg-[#1E182E] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg px-3 py-2 hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242] transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="text-xs text-[#5A5268] dark:text-[#BFB5D4] italic px-1">
                Checking the store details…
              </div>
            )}

            {error && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 bg-white dark:bg-[#1A1527] border-t border-[#E5DEF0] dark:border-[#362C4F] flex items-center gap-2"
          >
            <label htmlFor="concierge-input" className="sr-only">
              Ask the Handicraft Customer Helpline
            </label>
            <input
              id="concierge-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about products, delivery, payment or returns…"
              className="flex-1 px-3 py-2 text-xs bg-[#FBF9FD] dark:bg-[#120E1D] text-[#211B2E] dark:text-[#F5F1FC] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg focus:outline-none focus:border-[#5E43A6] dark:focus:border-[#B89FF6]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send chat message"
              className="p-2 bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
