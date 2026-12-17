// Google reviews of Ola Voyage's Business Profile, from the Google Places API (new).
// One Google call at most every 12 hours (kept in the edge cache, not cleared by rate purges),
// so the cost stays tiny. Without a key, or if the profile can't be found, the site hides the block.
import type { Env } from './env';

export type GoogleReview = { author: string; authorUrl?: string; photo?: string; rating: number; text: string; when: string; at: string };
export type GoogleReviews = { name: string; rating: number; count: number; mapsUrl: string; writeUrl: string; reviews: GoogleReview[] } | null;

const TTL = 12 * 60 * 60;
const KEY = 'https://cache.olavoyage.internal/google-reviews/v1';
const FIELDS = 'id,displayName,rating,userRatingCount,googleMapsUri,reviews';

type GPlace = {
  id: string; displayName?: { text?: string }; rating?: number; userRatingCount?: number; googleMapsUri?: string;
  reviews?: { rating?: number; text?: { text?: string }; originalText?: { text?: string }; relativePublishTimeDescription?: string; publishTime?: string;
    authorAttribution?: { displayName?: string; uri?: string; photoUri?: string } }[];
};

async function g<T>(env: Env, path: string, fields: string, body?: object): Promise<T | null> {
  const r = await fetch(`https://places.googleapis.com/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY ?? '', 'X-Goog-FieldMask': fields },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) { console.error('google reviews', r.status, (await r.text()).slice(0, 300)); return null; }
  return (await r.json()) as T;
}

async function load(env: Env): Promise<GoogleReviews> {
  if (!env.GOOGLE_MAPS_API_KEY) return null;
  let p: GPlace | null = null;
  const id = env.GOOGLE_PLACE_ID?.trim();
  if (id) p = await g<GPlace>(env, `/places/${encodeURIComponent(id)}?languageCode=en`, FIELDS);
  else {
    // Find the profile by name; only accept a result that really is Ola Voyage.
    const r = await g<{ places?: GPlace[] }>(env, '/places:searchText', FIELDS.split(',').map((f) => `places.${f}`).join(','), {
      textQuery: env.GOOGLE_PLACE_QUERY?.trim() || 'Ola Voyage Tourism Dubai', languageCode: 'en', regionCode: 'ae', pageSize: 5,
    });
    p = r?.places?.find((x) => /ola\s*voyage/i.test(x.displayName?.text ?? '')) ?? null;
  }
  if (!p?.id) return null;
  return {
    name: p.displayName?.text ?? 'Ola Voyage',
    rating: Math.round((p.rating ?? 0) * 10) / 10,
    count: p.userRatingCount ?? 0,
    mapsUrl: p.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${p.id}`,
    writeUrl: `https://search.google.com/local/writereview?placeid=${encodeURIComponent(p.id)}`,
    reviews: (p.reviews ?? [])
      .map((r) => ({
        author: r.authorAttribution?.displayName ?? 'Google user',
        authorUrl: r.authorAttribution?.uri,
        photo: r.authorAttribution?.photoUri,
        rating: r.rating ?? 0,
        text: (r.text?.text ?? r.originalText?.text ?? '').trim().slice(0, 600),
        when: r.relativePublishTimeDescription ?? '',
        at: r.publishTime ?? '',
      }))
      .filter((r) => r.text),
  };
}

let memo: { at: number; v: GoogleReviews } | null = null;

export async function googleReviews(env: Env, fresh = false): Promise<GoogleReviews> {
  if (!fresh && memo && Date.now() - memo.at < 10 * 60 * 1000) return memo.v;
  const cache = typeof caches !== 'undefined' && 'default' in caches ? (caches as unknown as { default: Cache }).default : null;
  if (!fresh && cache) {
    const hit = await cache.match(KEY);
    if (hit) { const v = (await hit.json()) as GoogleReviews; memo = { at: Date.now(), v }; return v; }
  }
  const v = await load(env).catch((e) => { console.error('google reviews', e); return null; });
  memo = { at: Date.now(), v };
  // A miss is remembered for 1 hour only, so a new key or profile shows up soon.
  if (cache) await cache.put(KEY, new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${v ? TTL : 3600}` } }));
  return v;
}
