// "Rate your trip": lists past booked items the guest hasn't reviewed yet, with a short form for each.
import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { api, ApiError, type GoogleReviews, type ReviewableItem } from '@/lib/api';
import { Btn } from '@/components/ui';
import { fmtDay, img } from '@/lib/utils';

function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <span className="flex gap-1" role="radiogroup" aria-label="Your rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(n)} className="text-[#f5a524]">
          <Star size={28} fill={n <= value ? 'currentColor' : 'none'} strokeWidth={1.6} />
        </button>
      ))}
    </span>
  );
}

function ReviewForm({ item, onDone }: { item: ReviewableItem; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    setErr('');
    if (!rating) return setErr('Please choose 1 to 5 stars.');
    setBusy(true);
    try { await api.reviewSubmit({ itemId: item.itemId, rating, title, text }); onDone(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <StarPicker value={rating} onChange={setRating} />
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Title (optional)" className="h-11 rounded-xl border border-line-strong px-3 text-[15px]" />
      <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={4} placeholder="What did you enjoy? Anything we could do better?" className="rounded-xl border border-line-strong p-3 text-[15px]" />
      {err && <p className="text-sm text-sale">{err}</p>}
      <Btn size="sm" onClick={() => void send()} disabled={busy} className="self-start">{busy ? 'Sending…' : 'Post review'}</Btn>
      <p className="text-xs text-muted">Your first name, last initial and country are shown with your review.</p>
    </div>
  );
}

export function ReviewPrompt() {
  const [items, setItems] = useState<ReviewableItem[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [thanks, setThanks] = useState(false);
  const [google, setGoogle] = useState<GoogleReviews>(null);
  useEffect(() => { api.reviewsPending().then(setItems).catch(() => setItems([])); api.googleReviews().then(setGoogle).catch(() => null); }, []);
  if (!items || (!items.length && !thanks)) return null;
  return (
    <div className="mb-5 flex flex-col gap-3 rounded-[20px] bg-white p-5">
      <h2 className="font-display text-lg font-bold">Rate your trip</h2>
      {thanks && (
        <p className="rounded-xl bg-lime-soft p-3 text-sm">
          Thank you! Your review is now on our website.
          {google?.writeUrl && <> It would help us a lot if you also shared it on <a href={google.writeUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Google</a>.</>}
        </p>
      )}
      {items.map((i) => (
        <div key={i.itemId} className="flex flex-col gap-2 rounded-2xl border border-line p-3">
          <div className="flex items-center gap-3">
            {i.image && <img src={img(i.image)} alt="" className="size-12 rounded-xl object-cover" />}
            <div className="min-w-0 flex-1"><b className="block truncate text-[15px]">{i.title}</b><small className="text-muted">{fmtDay(i.date)} · {i.bookingId}</small></div>
            {open !== i.itemId && <Btn size="sm" onClick={() => setOpen(i.itemId)}>Write a review</Btn>}
          </div>
          {open === i.itemId && <ReviewForm item={i} onDone={() => { setItems(items.filter((x) => x.itemId !== i.itemId)); setOpen(null); setThanks(true); }} />}
        </div>
      ))}
    </div>
  );
}
