// "Chat with Ola": the site's assistant. Messages go to /api/chat; the conversation is kept for the browser tab only.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bot, RotateCcw, Send, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type Turn = { role: 'user' | 'assistant'; content: string };
const KEY = 'ov-chat';
/** Groups one visitor's messages in the admin chat log. */
const sid = (() => {
  try {
    let v = sessionStorage.getItem('ov-chat-sid');
    if (!v) sessionStorage.setItem('ov-chat-sid', (v = Math.random().toString(36).slice(2, 12)));
    return v;
  } catch {
    return '';
  }
})();
const HELLO: Turn = { role: 'assistant', content: "Hi, I'm Ola from Ola Voyage 👋 Looking for a tour, a desert safari or tickets? Tell me your dates and who's travelling and I'll find the best options." };
const IDEAS = ['Best things to do in Dubai', 'Desert safari prices', 'I am a travel agent'];

const load = (): Turn[] => {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(t) && t.length ? t : [HELLO];
  } catch {
    return [HELLO];
  }
};

/** Renders **bold**, [links](/path) and line breaks. Only site paths become links. */
function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  text.split('\n').forEach((line, li) => {
    if (li) out.push(<br key={`br${li}`} />);
    const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      if (m.index > last) out.push(line.slice(last, m.index));
      const k = `${li}-${m.index}`;
      if (m[3]) out.push(<b key={k}>{m[3]}</b>);
      else {
        const href = m[2].replace(/^https?:\/\/(www\.)?olavoyage\.ae/, '') || '/';
        if (href.startsWith('/') && !href.startsWith('//')) out.push(<Link key={k} to={href} className="font-semibold text-lime-d underline">{m[1]}</Link>);
                else out.push(m[1]);
      }
      last = m.index + m[0].length;
    }
    if (last < line.length) out.push(line.slice(last));
  });
  return <>{out}</>;
}

/** Opens the chat from anywhere on the site, optionally with a message typed in for the guest. */
export const openChat = (text?: string) => window.dispatchEvent(new CustomEvent('ov-open-chat', { detail: text ?? '' }));

export function ChatWidget({ raised }: { raised?: boolean }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>(load);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen(true);
      const t = (e as CustomEvent<string>).detail;
      if (t) setText(t);
    };
    window.addEventListener('ov-open-chat', onOpen);
    return () => window.removeEventListener('ov-open-chat', onOpen);
  }, []);

  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(turns.slice(-30))); } catch { /* private mode */ }
    end.current?.scrollIntoView({ block: 'end' });
  }, [turns, open]);

  async function send(msg: string) {
    const content = msg.trim();
    if (!content || busy) return;
    const next = [...turns, { role: 'user' as const, content }];
    setTurns(next);
    setText('');
    setBusy(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: next.filter((t) => t.content !== HELLO.content).slice(-20), page: pathname, sid }),
      });
      const data = await res.json().catch(() => ({}));
      setTurns([...next, { role: 'assistant', content: data.reply || 'Sorry, something went wrong. Please try again.' }]);
    } catch {
      setTurns([...next, { role: 'assistant', content: 'You seem to be offline. Please try again.' }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="print:hidden">
      {open && (
        <div className="fixed inset-x-2 bottom-2 z-50 flex max-h-[80vh] flex-col overflow-hidden rounded-2xl border bg-white shadow-pop sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[380px]">
          <div className="flex items-center gap-2 bg-char px-4 py-3 text-white">
            <Bot className="size-5" />
            <div className="flex-1 leading-tight">
              <div className="font-semibold">Ola · Ola Voyage</div>
              <div className="text-xs opacity-80">Travel assistant · replies instantly</div>
            </div>
            {turns.length > 1 && (
              <button type="button" aria-label="New chat" title="New chat" disabled={busy} onClick={() => { setTurns([HELLO]); setText(''); }} className="flex items-center gap-1 rounded-full px-2 py-1 text-xs hover:bg-white/15"><RotateCcw className="size-4" />New chat</button>
            )}
            <button type="button" aria-label="Close chat" onClick={() => setOpen(false)} className="rounded-full p-1 hover:bg-white/15"><X className="size-5" /></button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto bg-soft p-3 text-sm">
            {turns.map((t, i) => (
              <div key={i} className={cn('max-w-[85%] rounded-2xl px-3 py-2 break-words', t.role === 'user' ? 'ml-auto bg-char text-white' : 'bg-white text-ink shadow-sm')}>
                {t.role === 'assistant' ? <Rich text={t.content} /> : t.content}
              </div>
            ))}
            {busy && <div className="w-16 rounded-2xl bg-white px-3 py-2 text-center text-ink/60 shadow-sm">•••</div>}
            {turns.length === 1 && !busy && (
              <div className="flex flex-wrap gap-2 pt-1">
                {IDEAS.map((q) => (
                  <button key={q} type="button" onClick={() => send(q)} className="rounded-full border border-lime-d/40 bg-white px-3 py-1 text-xs text-lime-d hover:bg-lime-soft">{q}</button>
                ))}
              </div>
            )}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-center gap-2 border-t p-2">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1500} placeholder="Ask about tours, prices, dates…" aria-label="Your message" className="min-w-0 flex-1 rounded-full border px-4 py-2 text-[16px] outline-none focus:border-lime-d sm:text-sm" />
            <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="grid size-10 place-items-center rounded-full bg-lime text-lime-ink disabled:opacity-40"><Send className="size-4" /></button>
          </form>
        </div>
      )}
      {!open && (
        <button type="button" onClick={() => setOpen(true)} aria-label="Chat with Ola" className={cn('fixed right-4 bottom-4 z-40 flex h-14 items-center gap-2 rounded-full bg-lime px-5 font-semibold text-lime-ink shadow-pop', raised && 'max-lg:bottom-[88px]')}>
          <Bot className="size-5" /> <span className="text-sm">Chat with us</span>
        </button>
      )}
    </div>
  );
}
