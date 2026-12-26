import { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, Send, Zap } from 'lucide-react';
import { CHAT_UNAVAILABLE_MESSAGE } from '../types';
import { SafeMarkdown } from './SafeMarkdown';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  isError?: boolean;
}

interface ChatTabProps {
  chatUrl: string;
}

const EXAMPLE_QUESTIONS = [
  'How many units will I use in June?',
  'How much can I save with an inverter AC?',
  'Estimate units for 5 people, 3 rooms, and 2 ACs running 8 hours a day.',
  'Which month usually has the highest electricity bill?',
];

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function ChatTab({ chatUrl }: ChatTabProps) {
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, loading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleNewChat = () => {
    abortRef.current?.abort();
    setLoading(false);
    setMessages([]);
    setInput('');
    setSessionId(createSessionId());
    textareaRef.current?.focus();
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;

    const userMessage: ChatMessage = {
      id: createSessionId(),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!overrideText) setInput('');
    setLoading(true);

    const targetUrl = chatUrl.trim();
    if (!isValidHttpUrl(targetUrl)) {
      setMessages((prev) => [
        ...prev,
        {
          id: createSessionId(),
          role: 'assistant',
          content: CHAT_UNAVAILABLE_MESSAGE,
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'sendMessage',
          sessionId,
          chatInput: text,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error('Request failed');
      }

      const data: unknown = await response.json();
      let replyText = '';

      if (data && typeof data === 'object') {
        if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
          const first = data[0] as Record<string, unknown>;
          if (typeof first.output === 'string') {
            replyText = first.output;
          }
        } else {
          const obj = data as Record<string, unknown>;
          if (typeof obj.output === 'string') {
            replyText = obj.output;
          }
        }
      }

      if (!replyText.trim()) {
        throw new Error('Empty output');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: createSessionId(),
          role: 'assistant',
          content: replyText,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      // If user explicitly clicked New chat, skip appending stale error
      if (abortRef.current !== controller) return;
      void err;
      setMessages((prev) => [
        ...prev,
        {
          id: createSessionId(),
          role: 'assistant',
          content: CHAT_UNAVAILABLE_MESSAGE,
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      clearTimeout(timeoutId);
      if (abortRef.current === controller) {
        setLoading(false);
        abortRef.current = null;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  return (
    <div className="mx-auto max-w-3xl py-1 sm:py-4 panel-enter">
      <section className="flex flex-col rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] min-h-[calc(100vh-180px)] md:h-[calc(100vh-165px)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E3EAE6] dark:border-[#24343B] px-5 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF] shrink-0">
              <Zap className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-[#111C1B] dark:text-[#F1F5F4] truncate">
                Chat
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
                Ask about your monthly units in plain English
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#F7FAF8] dark:bg-[#1C2A30] px-3.5 text-sm font-semibold text-[#111C1B] dark:text-[#F1F5F4] hover:border-[#0F766E] dark:hover:border-[#2DD4BF] transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="h-4 w-4 text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
            <span>New chat</span>
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 space-y-4">
          {messages.length === 0 && !loading ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-6 space-y-6">
              <div className="max-w-md space-y-2">
                <h2 className="text-2xl font-bold text-[#111C1B] dark:text-[#F1F5F4] [text-wrap:balance]">
                  Ask anything about your electricity use
                </h2>
                <p className="text-base text-slate-600 dark:text-slate-300">
                  Type a question below or pick an example to start.
                </p>
              </div>

              <div className="grid w-full max-w-lg grid-cols-1 gap-2.5 text-left">
                {EXAMPLE_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-[#FAFBF9] dark:bg-[#10191D] px-4 py-3.5 text-base text-[#111C1B] dark:text-[#F1F5F4] hover:border-[#0F766E] dark:hover:border-[#2DD4BF] hover:bg-[#0F766E]/5 dark:hover:bg-[#2DD4BF]/10 active:scale-[0.99] transition-all"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) =>
                msg.role === 'user' ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl rounded-br-md bg-[#0F766E] dark:bg-[#14B8A6] px-4 py-3 text-base leading-relaxed text-white dark:text-[#042F2E] whitespace-pre-wrap break-words shadow-xs">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="flex justify-start">
                    <div
                      className={`max-w-[90%] sm:max-w-[82%] rounded-2xl rounded-bl-md border px-4 py-3.5 break-words ${
                        msg.isError
                          ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200 text-base font-medium'
                          : 'border-[#E3EAE6] dark:border-[#24343B] bg-[#FAFBF9] dark:bg-[#10191D] text-[#111C1B] dark:text-[#F1F5F4]'
                      }`}
                    >
                      {msg.isError ? (
                        <p>{msg.content}</p>
                      ) : (
                        <div className="text-base leading-relaxed">
                          <SafeMarkdown content={msg.content} />
                        </div>
                      )}
                    </div>
                  </div>
                ),
              )}

              {/* Typing indicator */}
              {loading && (
                <div className="flex justify-start" aria-live="polite" aria-label="Typing">
                  <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-[#E3EAE6] dark:border-[#24343B] bg-[#FAFBF9] dark:bg-[#10191D] px-4 py-3.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0F766E]/60 dark:bg-[#2DD4BF]/70 animate-bounce [animation-delay:-0.3s]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0F766E]/60 dark:bg-[#2DD4BF]/70 animate-bounce [animation-delay:-0.15s]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0F766E]/60 dark:bg-[#2DD4BF]/70 animate-bounce" />
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <div className="border-t border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-3.5 sm:p-4 shrink-0">
          <div className="flex items-end gap-2.5">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about your monthly units..."
              aria-label="Type your message"
              className="min-h-[48px] max-h-32 flex-1 resize-none rounded-2xl border-2 border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-4 py-3 text-base text-[#111C1B] dark:text-[#F1F5F4] placeholder:text-slate-400 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:bg-white dark:focus:bg-[#10191D] focus:outline-none"
            />
            <button
              type="button"
              disabled={!input.trim() || loading}
              onClick={() => void sendMessage()}
              aria-label="Send message"
              className="inline-flex h-12 w-12 sm:w-auto sm:px-5 items-center justify-center gap-2 rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] text-base font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed transition-all shrink-0"
            >
              <Send className="h-5 w-5" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
