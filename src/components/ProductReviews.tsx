// Guest reviews for the product page being viewed. Reviews come only from guests who booked it (via My bookings).
import { useEffect, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { api, type ReviewSummary } from '@/lib/api';

export function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex text-[#f5a524]" aria-label={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} fill={i <= Math.round(n) ? 'currentColor' : 'none'} strokeWidth={1.6} aria-hidden="true" />)}
    </span>
  );
}

const month = (d: string) => { try { return new Date(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); } catch { return d; } };

export function ProductReviews({ kind, url }: { kind: 'activity' | 'transfer' | 'package'; url?: string }) {
  const { pathname } = useLocation();
  const path = url ?? pathname;
  const [d, setD] = useState<ReviewSummary | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let on = true;
    api.reviews(kind, path).then((v) => on && setD(v)).catch(() => on && setD({ rating: 0, count: 0, items: [] }));
    return () => { on = false; };
  }, [kind, path]);
  if (!d) return null;
  const items = more ? d.items : d.items.slice(0, 4);
  return (
    <section className="flex flex-col gap-4 border-b border-line py-6" id="reviews">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-[21px] font-extrabold">Guest reviews</h2>
        {d.count > 0 && <span className="flex items-center gap-2 text-sm"><b className="text-lg">{d.rating.toFixed(1)}</b><Stars n={d.rating} /><span className="text-muted">{d.count} review{d.count === 1 ? '' : 's'}</span></span>}
      </div>
      {d.count === 0 ? (
        <p className="text-sm text-muted">No reviews yet. Travelled with us? After your trip you can leave a review from <Link to="/bookings" className="font-semibold text-lime-d underline">My bookings</Link>.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {items.map((r) => (
              <figure key={r.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4">
                <div className="flex items-center justify-between gap-2"><Stars n={r.rating} size={15} /><span className="text-xs text-muted">Travelled {month(r.travelDate)}</span></div>
                {r.title && <b className="font-display text-[15px]">{r.title}</b>}
                <blockquote className="whitespace-pre-line text-[14px] leading-relaxed text-ink2">{r.text}</blockquote>
                <figcaption className="text-[13px] font-semibold">{r.name}{r.country ? <span className="font-normal text-muted"> · {r.country}</span> : null}{kind === 'transfer' && r.product ? <span className="block font-normal text-muted">{r.product}</span> : null}</figcaption>
                {r.reply && <p className="rounded-xl bg-soft p-3 text-[13px]"><b>Reply from Ola Voyage: </b>{r.reply}</p>}
              </figure>
            ))}
          </div>
          {d.items.length > 4 && !more && <button type="button" onClick={() => setMore(true)} className="self-start text-sm font-semibold text-lime-d underline">Show all {d.items.length} reviews</button>}
          <p className="text-xs text-muted">Reviews are from verified guests who booked with Ola Voyage.</p>
        </>
      )}
    </section>
  );
}
