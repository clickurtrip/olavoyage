// Guest reviews of our own products (activities, transfers, packages), stored in ClickUrTrip's Review table
// (Bubble workflows ov_review_create / ov_reviews_list; staff moderation uses vc_review_update).
// Only a guest with a booking for that product, after the travel date, can review it (one review per booked item),
// so every review is from a real traveller. Reviews show at once ("approved"); staff can hide one or reply in Admin → Reviews.
// The site's D1 keeps only a small list of booked items already reviewed, so My bookings never asks twice.
import type { Booking, BookingItem } from '../../shared/types';
import type { D1Like, Env } from './env';
import { callBubble } from './bubble';
import { cached } from './cache';

export type ProductReview = { id: string; name: string; country?: string; rating: number; title?: string; text: string; travelDate: string; at: string; product?: string; reply?: string };
export type ReviewSummary = { rating: number; count: number; items: ProductReview[] };
export type ReviewableItem = { bookingId: string; itemId: string; kind: string; title: string; image?: string; date: string; url: string };

type BubbleReview = { id: string; title: string; text: string; rating: number; date: string; name: string; email: string; city: string; month: string; status: string; reply: string; handle: string; productId: string; service: string; importedFrom: string; batch: string };

let ready = false;
async function db(env: Env): Promise<D1Like | null> {
  if (!env.ADMIN_DB) return null;
  if (!ready) {
    await env.ADMIN_DB.prepare('CREATE TABLE IF NOT EXISTS reviewed_items (item_id TEXT PRIMARY KEY, review_id TEXT, at TEXT NOT NULL)').run();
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

const SERVICE: Record<string, string> = { activity: 'Activity', transfer: 'Transfer', package: 'Package' };
const today = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10); // Dubai date
const shortName = (n?: string) => {
  const parts = String(n ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Guest';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};
const monthOf = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  return isNaN(+t) ? '' : t.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

async function listBubble(env: Env, p: { product_id?: string; status?: string }): Promise<BubbleReview[]> {
  const r = await callBubble<{ reviews?: BubbleReview[] }>(env, 'ov_reviews_list', p).catch((e: Error) => {
    if (/not found/i.test(e.message)) throw new Error('Reviews are not switched on in ClickUrTrip yet: deploy Bubble (ov_reviews_list) to live.');
    throw e;
  });
  return Array.isArray(r?.reviews) ? r.reviews : [];
}

const toReview = (r: BubbleReview): ProductReview => ({
  id: r.id, name: r.name || 'Guest', country: r.city || undefined, rating: Number(r.rating) || 0, title: r.title || undefined, text: r.text,
  travelDate: r.month, at: r.date, product: r.handle || undefined, reply: r.reply || undefined,
});

/** Approved reviews of one product page. Cached at the edge (10 min), so a new review shows within minutes. */
export async function reviewsFor(env: Env, kind: string, url: string): Promise<ReviewSummary> {
  const key = productKey(kind, url);
  if (!key) return { rating: 0, count: 0, items: [] };
  return cached('reviews', { key }, async () => {
    // Until the Bubble workflow is live, show "no reviews yet" rather than breaking the page.
    const list = await listBubble(env, { product_id: key, status: 'approved' }).catch(() => [] as BubbleReview[]);
    const avg = list.length ? list.reduce((s, r) => s + (Number(r.rating) || 0), 0) / list.length : 0;
    return { rating: Math.round(avg * 10) / 10, count: list.length, items: list.slice(0, 30).map(toReview) };
  });
}

/** Past, not cancelled items of the guest's bookings that they haven't reviewed yet. */
export async function reviewable(env: Env, bookings: Booking[]): Promise<ReviewableItem[]> {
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
  const d = await db(env);
  if (!items.length || !d) return items;
  const done = await d.prepare(`SELECT item_id FROM reviewed_items WHERE item_id IN (${items.map(() => '?').join(',')})`).bind(...items.map((i) => i.itemId)).all<{ item_id: string }>();
  const seen = new Set(done.results.map((r) => r.item_id));
  return items.filter((i) => !seen.has(i.itemId));
}

export async function submitReview(
  env: Env, guest: { name?: string; email?: string; country?: string }, bookings: Booking[],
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
  // Claim the item first, so a double click can't post two reviews.
  const claim = await d.prepare('INSERT OR IGNORE INTO reviewed_items (item_id, at) VALUES (?, ?)').bind(item.itemId, new Date().toISOString()).run();
  if ((claim as { meta?: { changes?: number } }).meta?.changes === 0) return { error: 'You have already reviewed this trip. Thank you!' };
  try {
    const r = await callBubble<{ id?: string }>(env, 'ov_review_create', {
      service: SERVICE[item.kind] ?? 'Activity', rating, title: String(p.title ?? '').trim().slice(0, 120), text,
      name: shortName(guest.name), email: String(guest.email ?? ''), city: String(guest.country ?? '').slice(0, 40),
      month: monthOf(item.date), product_id: productKey(item.kind, item.url), handle: item.title,
      imported_from: `OlaVoyage.ae booking ${item.bookingId}`, batch: item.itemId,
    });
    await d.prepare('UPDATE reviewed_items SET review_id = ? WHERE item_id = ?').bind(String(r?.id ?? ''), item.itemId).run();
  } catch (e) {
    await d.prepare('DELETE FROM reviewed_items WHERE item_id = ?').bind(item.itemId).run();
    throw e;
  }
  return { ok: true };
}

// ---------- Admin ----------
const toAdmin = (s: string) => (s === 'approved' ? 'published' : s);
export async function adminReviews(env: Env, status?: string) {
  const list = await listBubble(env, status ? { status: status === 'published' ? 'approved' : status } : {});
  return list.map((r) => ({
    ...toReview(r), status: toAdmin(r.status), bookingId: r.importedFrom.replace(/^OlaVoyage\.ae booking /, ''),
    kind: r.service.toLowerCase(), path: r.productId === 'transfers' ? '/transfers' : r.productId,
  }));
}
export async function adminReviewSave(env: Env, p: { id: string; status?: string; reply?: string }) {
  const cur = (await listBubble(env, {})).find((r) => r.id === p.id);
  if (!cur) return { ok: false };
  const status = p.status === 'hidden' ? 'hidden' : p.status === 'published' ? 'approved' : cur.status || 'approved';
  const reply = typeof p.reply === 'string' ? p.reply.trim().slice(0, 1000) : cur.reply;
  await callBubble(env, 'vc_review_update', { review: p.id, status, reply, approved_by: 'OlaVoyage.ae admin', ...(status === 'hidden' ? { hidden_reason: 'Hidden in OlaVoyage.ae admin' } : {}) });
  return { ok: true };
}
