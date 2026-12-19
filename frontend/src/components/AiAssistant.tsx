import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import { deckImage } from '../images';
import type { Lot } from '../types';
import { formatINR } from '../utils';
import { Photo } from './Photo';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  suggestedLot?: Lot | null;
  source?: string;
}

const SUGGESTIONS = [
  'Cheap parking in Koramangala',
  'EV charging near MG Road',
  'Quiet deck tonight',
];

export default function AiAssistant({ lots }: { lots: Lot[] }) {
  const { navigate, user } = useApp();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 0,
      role: 'assistant',
      text: 'Namaste! I’m Bayzo AI. Ask me for cheap, EV-friendly or quiet parking anywhere in Bengaluru.',
    },
  ]);
  const idRef = useRef(1);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    }
  }, [open, messages, busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const send = async (raw: string) => {
    const message = raw.trim();
    if (!message || busy) return;
    setInput('');
    setMessages((m) => [...m, { id: idRef.current++, role: 'user', text: message }]);
    setBusy(true);
    try {
      const res = await api.aiChat(message);
      const suggested = res.suggestedLotId
        ? lots.find((l) => l.id === res.suggestedLotId) ?? null
        : null;
      setMessages((m) => [
        ...m,
        {
          id: idRef.current++,
          role: 'assistant',
          text: res.reply || 'Here’s what I found for you.',
          suggestedLot: suggested,
          source: res.source,
        },
      ]);
    } catch (err) {
      // Degrade gracefully: a helpful local fallback, never a dead panel.
      const fallback = [...lots]
        .filter((l) => l.availableSlots > 0)
        .sort((a, b) => a.pricePerHour - b.pricePerHour)[0] ?? null;
      setMessages((m) => [
        ...m,
        {
          id: idRef.current++,
          role: 'assistant',
          text: err instanceof ApiError && err.status === 0
            ? 'The Bayzo server is still waking up, so I can’t check live decks yet. Meanwhile, this deck usually has bays free:'
            : 'I couldn’t reach the AI service just now. Based on current availability, try this deck:',
          suggestedLot: fallback,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {open && (
        <section className="ai-panel" aria-label="Bayzo AI parking assistant">
          <header className="ai-head">
            <span className="ai-avatar" aria-hidden="true">✦</span>
            <span>
              <b>Bayzo AI</b>
              <small>{user ? `Parking help for ${user.name.split(' ')[0]}` : 'Parking help, instantly'}</small>
            </span>
            <button type="button" className="ai-close" onClick={() => setOpen(false)} aria-label="Close AI assistant">
              ×
            </button>
          </header>

          <div className="ai-messages" ref={scrollRef} aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`ai-msg ai-msg-${m.role}`}>
                <p>{m.text}</p>
                {m.suggestedLot && (
                  <button
                    type="button"
                    className="ai-lot-card"
                    onClick={() => {
                      setOpen(false);
                      navigate({ name: 'lot', id: m.suggestedLot!.id });
                    }}
                  >
                    <Photo
                      src={deckImage(m.suggestedLot)}
                      alt=""
                      area={m.suggestedLot.area}
                      seed={m.suggestedLot.id}
                      className="ai-lot-photo"
                    />
                    <span className="ai-lot-text">
                      <b>{m.suggestedLot.name}</b>
                      <span>
                        {m.suggestedLot.area} · {formatINR(m.suggestedLot.pricePerHour)}/hr ·{' '}
                        {m.suggestedLot.availableSlots} free
                      </span>
                      <span className="ai-lot-cta">View deck →</span>
                    </span>
                  </button>
                )}
                {m.source && <small className="ai-source">via {m.source}</small>}
              </div>
            ))}
            {busy && (
              <div className="ai-msg ai-msg-assistant" role="status" aria-label="Bayzo AI is typing">
                <span className="ai-typing" aria-hidden="true"><i /><i /><i /></span>
              </div>
            )}
          </div>

          <div className="ai-chips" role="group" aria-label="Suggested questions">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="ai-chip" disabled={busy} onClick={() => void send(s)}>
                {s}
              </button>
            ))}
          </div>

          <form
            className="ai-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <label className="sr-only" htmlFor="ai-input">Ask Bayzo AI about parking</label>
            <input
              id="ai-input"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about parking…"
              autoComplete="off"
              maxLength={300}
            />
            <button type="submit" className="btn btn-silver btn-sm" disabled={busy || !input.trim()}>
              Send
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={`ai-fab${open ? ' is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? 'Close Bayzo AI assistant' : 'Ask Bayzo AI about parking'}
        title="Ask Bayzo AI"
      >
        <span aria-hidden="true">{open ? '×' : '✦'}</span>
        {!open && <span className="ai-fab-label">Ask AI</span>}
      </button>
    </>
  );
}
