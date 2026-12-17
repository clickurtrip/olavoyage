// Guest reviews of our own products (activities, transfers, packages), kept in the site's D1 database.
// Only a guest with a booking for that product, after the travel date, can review it (one review per booked item),
// so every review is from a real traveller. Reviews show at once; staff can hide one or reply in Admin → Reviews.
import type { Booking, BookingItem } from '../../shared/types';
import type { D1Like, Env } from './env';

export type ProductReview = { id: number; name: string; country?: string; rating: number; title?: string; text: string; travelDate: string; at: string; product?: string; reply?: string };
export type ReviewSummary = { rating: number; count: number; items: ProductReview[] };
export type ReviewableItem = { bookingId: string; itemId: string; kind: string; title: string; image?: string; date: string; url: string };

const TABLE = `CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT UNIQUE NOT NULL, booking_id TEXT NOT NULL, uid TEXT NOT NULL,
  kind TEXT NOT NULL, product TEXT NOT NULL, product_name TEXT, name TEXT, country TEXT, rating INTEGER NOT NULL,
  title TEXT, text TEXT NOT NULL, travel_date TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published', reply TEXT)`;

let ready = false;
async function db(env: Env): Promise<D1Like | null> {
  if (!env.ADMIN_DB) return null;
  if (!ready) {
    await env.ADMIN_DB.prepare(TABLE).run();
    await env.ADMIN_DB.prepare('CREATE INDEX IF NOT EXISTS reviews_product ON reviews (product, status)').run();
    ready = true;
  }
  return env.ADMIN_DB;
}

/** The product page an item belongs to, as a path (/things-to-do/dubai/x). Transfers share one key: all transfers. */
export function productKey(kind: string, url?: string): string {
  if (kind === 'transfer') return 'transfers';
  const p = String(url ?? '').replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0].replace(/\/+$/, '');
  return p.startsWith('/') ? p.toLowerCase() : '';
}

const today = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10); // Dubai date
const shortName = (n?: string) => {
  const parts = String(n ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Guest';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

type Row = { id: number; name: string; country: string; rating: number; title: string; text: string; travel_date: string; at: string; product: string; product_name: string; reply: string };
const toReview = (r: Row): ProductReview => ({
  id: r.id, name: r.name || 'Guest', country: r.country || undefined, rating: r.rating, title: r.title || undefined, text: r.text,
  travelDate: r.travel_date, at: r.at, product: r.product_name || undefined, reply: r.reply || undefined,
});

export async function reviewsFor(env: Env, kind: string, url: string): Promise<ReviewSummary> {
  const d = await db(env);
  const key = productKey(kind, url);
  if (!d || !key) return { rating: 0, count: 0, items: [] };
  const [agg, list] = await Promise.all([
    d.prepare("SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE product = ? AND status = 'published'").bind(key).first<{ n: number; avg: number }>(),
    d.prepare("SELECT * FROM reviews WHERE product = ? AND status = 'published' ORDER BY at DESC LIMIT 30").bind(key).all<Row>(),
  ]);
  return { rating: Math.round((agg?.avg ?? 0) * 10) / 10, count: agg?.n ?? 0, items: list.results.map(toReview) };
}

/** Past, not cancelled items of the guest's bookings that they haven't reviewed yet. */
export async function reviewable(env: Env, bookings: Booking[]): Promise<ReviewableItem[]> {
  const d = await db(env);
  if (!d) return [];
  const t = today();
  const items: ReviewableItem[] = [];
  for (const b of bookings) {
    if (b.status === 'cancelled' || b.status === 'pending_payment') continue;
    for (const i of b.items as (BookingItem & { url?: string })[]) {
      if (i.status === 'cancelled' || !i.date || i.date > t) continue;
      if (!productKey(i.kind, i.url)) continue;
      items.push({ bookingId: b.id, itemId: i.id, kind: i.kind, title: i.title, image: i.image, date: i.date, url: i.url ?? '/transfers' });
    }
  }
  if (!items.length) return [];
  const done = await d.prepare(`SELECT item_id FROM reviews WHERE item_id IN (${items.map(() => '?').join(',')})`).bind(...items.map((i) => i.itemId)).all<{ item_id: string }>();
  const seen = new Set(done.results.map((r) => r.item_id));
  return items.filter((i) => !seen.has(i.itemId));
}

export async function submitReview(
  env: Env, uid: string, guest: { name?: string; country?: string }, bookings: Booking[],
  p: { itemId: string; rating: number; title?: string; text: string },
): Promise<{ ok: true } | { error: string }> {
  const d = await db(env);
  if (!d) return { error: 'Reviews are not available right now.' };
  const item = (await reviewable(env, bookings)).find((i) => i.itemId === p.itemId);
  if (!item) return { error: 'You can review a trip once it has taken place, one review per booked item.' };
  const rating = Math.round(Number(p.rating));
  const text = String(p.text ?? '').trim().slice(0, 2000);
  if (!(rating >= 1 && rating <= 5)) return { error: 'Please choose 1 to 5 stars.' };
  if (text.length < 10) return { error: 'Please write a few words about your experience.' };
  await d.prepare(
    'INSERT INTO reviews (item_id, booking_id, uid, kind, product, product_name, name, country, rating, title, text, travel_date, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).bind(item.itemId, item.bookingId, uid, item.kind, productKey(item.kind, item.url), item.title, shortName(guest.name), String(guest.country ?? '').slice(0, 40),
    rating, String(p.title ?? '').trim().slice(0, 120), text, item.date, new Date().toISOString()).run();
  return { ok: true };
}

// ---------- Admin ----------
export async function adminReviews(env: Env, status?: string) {
  const d = await db(env);
  if (!d) return [];
  const q = status ? d.prepare('SELECT * FROM reviews WHERE status = ? ORDER BY id DESC LIMIT 500').bind(status) : d.prepare('SELECT * FROM reviews ORDER BY id DESC LIMIT 500');
  return (await q.all<Row & { status: string; booking_id: string; kind: string }>()).results.map((r) => ({ ...toReview(r), status: r.status, bookingId: r.booking_id, kind: r.kind, path: r.product }));
}
export async function adminReviewSave(env: Env, p: { id: number; status?: string; reply?: string }) {
  const d = await db(env);
  if (!d) return { ok: false };
  if (p.status === 'published' || p.status === 'hidden') await d.prepare('UPDATE reviews SET status = ? WHERE id = ?').bind(p.status, p.id).run();
  if (typeof p.reply === 'string') await d.prepare('UPDATE reviews SET reply = ? WHERE id = ?').bind(p.reply.trim().slice(0, 1000), p.id).run();
  return { ok: true };
}
