// Ola Voyage's Google rating and latest reviews (live from Google, refreshed twice a day by the Worker).
// Hidden entirely until Google returns the profile, so nothing shows half-built.
import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { api, type GoogleReviews } from '@/lib/api';

let shared: Promise<GoogleReviews> | null = null;
function useGoogleReviews() {
  const [d, setD] = useState<GoogleReviews>(null);
  useEffect(() => {
    let on = true;
    (shared ??= api.googleReviews().catch(() => null)).then((v) => on && setD(v));
    return () => { on = false; };
  }, []);
  return d;
}

const G = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex text-[#fbbc04]" aria-label={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} fill={i <= Math.round(n) ? 'currentColor' : 'none'} strokeWidth={1.6} aria-hidden="true" />)}
    </span>
  );
}

/** Small badge for the footer. */
export function GoogleRatingBadge() {
  const d = useGoogleReviews();
  if (!d || !d.count) return null;
  return (
    <a href={d.mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 self-start rounded-lg bg-[#232a26] px-3 py-2 text-[#dde3df] hover:bg-[#2c3530]">
      <G /> <b className="text-white">{d.rating.toFixed(1)}</b> <Stars n={d.rating} size={14} /> <span className="text-xs">{d.count} Google review{d.count === 1 ? '' : 's'}</span>
    </a>
  );
}

/** Home page section with the latest reviews and a "Write a review" button. */
export function GoogleReviewsSection() {
  const d = useGoogleReviews();
  if (!d || !d.count) return null;
  return (
    <section className="py-11"><div className="wrap">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-[26px] font-bold leading-tight">What our guests say</h2>
          <a href={d.mapsUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-2 text-sm text-muted hover:underline">
            <G /> <b className="text-ink">{d.rating.toFixed(1)}</b> <Stars n={d.rating} /> from {d.count} review{d.count === 1 ? '' : 's'} on Google
          </a>
        </div>
        <a href={d.writeUrl} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-soft">Write a review</a>
      </div>
      {d.reviews.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {d.reviews.slice(0, 6).map((r, i) => (
            <figure key={i} className="flex flex-col gap-3 rounded-[18px] border border-line bg-white p-5">
              <div className="flex items-center justify-between"><Stars n={r.rating} /><G /></div>
              <blockquote className="line-clamp-6 text-[14.5px] leading-relaxed">{r.text}</blockquote>
              <figcaption className="mt-auto flex items-center gap-2.5 text-sm">
                {r.photo ? <img src={r.photo} alt="" width={32} height={32} loading="lazy" referrerPolicy="no-referrer" className="size-8 rounded-full" /> : null}
                <span>
                  {r.authorUrl ? <a href={r.authorUrl} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">{r.author}</a> : <b>{r.author}</b>}
                  <span className="block text-xs text-muted">{r.when}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div></section>
  );
}
