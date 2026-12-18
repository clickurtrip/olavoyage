// BnB partners: B2B customers in ClickUrTrip marked "BNB" who send guests to olavoyage.ae.
// A guest arrives with the partner's link (olavoyage.ae/?p=<Referral Link>, which fills in the partner's code)
// or types the partner's code (ClickUrTrip "Referral Code") at checkout. A typed code always wins.
//
// Money rule (agreed 18 Dec), per booked line:
//   B2B price = ClickUrTrip cost × (1 + B2B markup)    (activities 0%, transfers 10%, packages 0%)
//   pool      = website price − B2B price              (never below 0)
//   discount  = pool × partner's pass-on share         (guest pays less)
//   commission= pool − discount                        (partner earns, once the trip is over)
// Example: website 127, cost 100 → pool 27; share 20% → guest saves 5.40, partner earns 21.60.
//
// Ola Voyage runs it end to end: the guest pays Ola Voyage; ClickUrTrip's Quotation keeps the Referrer, discount and
// commission for the books; the site's D1 keeps each partner sale for the partner area and Admin → Partners (payouts).
import type { Booking, CartItem, CartPrice, PricedItem } from '../../shared/types';
import { callBubble } from './bubble';
import { cached } from './cache';
import type { D1Like, Env } from './env';

export type Partner = { id: string; name: string; code: string; link: string; share: number; qr?: string; email?: string };

export const B2B_MARKUP: Record<string, number> = { activity: 0, transfer: 0.1, package: 0 };
/** Activities are priced Purchase × 1.27 (never below Min Selling), so before booking the cost is about price ÷ 1.27. */
const ACTIVITY_FACTOR = 1.27;

const r2 = (n: number) => Math.round(n * 100) / 100;
export const normCode = (c?: string) => String(c ?? '').trim().toUpperCase().slice(0, 30);

/** Splits one line's margin between the guest (discount) and the partner (commission). */
export function split(kind: string, sell: number, cost: number, share: number) {
  const b2b = cost * (1 + (B2B_MARKUP[kind] ?? 0));
  const pool = cost > 0 ? Math.max(0, sell - b2b) : 0;
  const s = Math.min(1, Math.max(0, Number(share) || 0));
  const discount = r2(pool * s);
  return { pool: r2(pool), discount, commission: r2(pool - discount) };
}

async function lookup(env: Env, by: { link?: string; code?: string; email?: string }): Promise<Partner | null> {
  const r = await callBubble<{ partners?: Partner[] }>(env, 'ov_partner_lookup', by).catch(() => null);
  const p = r?.partners?.[0];
  return p?.id ? { ...p, share: Number(p.share) || 0 } : null;
}

/** By code or link (cached 10 minutes at the edge: carts ask often). */
export async function findPartner(env: Env, by: { link?: string; code?: string }): Promise<Partner | null> {
  const code = normCode(by.code);
  const link = String(by.link ?? '').trim().slice(0, 40);
  if (!code && !link) return null;
  const key = code ? { code } : { link };
  return cached('partner', key, () => lookup(env, key));
}

/** The partner whose ClickUrTrip customer email matches the logged-in user (partner area). Not cached. */
export const partnerByEmail = (env: Env, email: string) => (email ? lookup(env, { email: email.trim() }) : Promise.resolve(null));

export const partnerUrl = (p: Partner) => `https://olavoyage.ae/?p=${encodeURIComponent(p.link)}`;

/** Cart preview: the same rule, with today's costs (activities estimated from the price; the booking uses the real cost). */
export async function partnerCartPrice(
  env: Env, items: CartItem[], base: CartPrice, coupon: string,
  costOf: (i: CartItem, priced: PricedItem) => Promise<number>,
): Promise<CartPrice> {
  const p = await findPartner(env, { code: coupon });
  if (!p) return { ...base, discount: 0, total: base.subtotal, vat: vatOf(base.subtotal), couponApplied: undefined, couponError: 'This code is not valid.' };
  let discount = 0;
  for (const i of items) {
    const priced = base.items.find((x) => x.key === i.key);
    const sell = priced?.price?.amount ?? 0;
    if (!sell) continue;
    const cost = await costOf(i, priced!).catch(() => 0);
    discount += split(i.kind, sell, cost, p.share).discount;
  }
  discount = r2(discount);
  const total = r2(base.subtotal - discount);
  return { ...base, discount, total, vat: vatOf(total), couponApplied: p.code, couponError: undefined, partnerName: p.name };
}
export const activityCostEstimate = (sell: number) => sell / ACTIVITY_FACTOR;
const vatOf = (gross: number) => r2(gross - gross / 1.05);

// ---------- Partner sales (D1) ----------
const TABLE = `CREATE TABLE IF NOT EXISTS partner_sales (
  booking_id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, partner_name TEXT, code TEXT, via TEXT, guest TEXT, items TEXT,
  first_date TEXT, last_date TEXT, total REAL, discount REAL, commission REAL, created_at TEXT NOT NULL,
  payout_at TEXT, payout_ref TEXT)`;
let ready = false;
async function db(env: Env): Promise<D1Like | null> {
  if (!env.ADMIN_DB) return null;
  if (!ready) {
    await env.ADMIN_DB.prepare(TABLE).run();
    await env.ADMIN_DB.prepare('CREATE INDEX IF NOT EXISTS partner_sales_partner ON partner_sales (partner_id)').run();
    ready = true;
  }
  return env.ADMIN_DB;
}

const shortGuest = (n: string) => {
  const p = n.trim().split(/\s+/).filter(Boolean);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0] ?? 'Guest';
};

export async function recordSale(env: Env, b: Booking, p: Partner, via: string, discount: number, commission: number) {
  const d = await db(env);
  if (!d) return;
  await d.prepare(`INSERT OR REPLACE INTO partner_sales (booking_id, partner_id, partner_name, code, via, guest, items, first_date, last_date, total, discount, commission, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(b.id, p.id, p.name, p.code, via === 'link' ? 'link' : 'code', shortGuest(b.lead.name),
    b.items.map((i) => i.title).join(' · ').slice(0, 300), b.firstDate, b.lastDate, b.total.amount, discount, commission, new Date().toISOString()).run();
}

export type SaleStatus = 'awaiting_payment' | 'upcoming' | 'earned' | 'paid_out' | 'cancelled';
export type PartnerSale = {
  bookingId: string; partnerId: string; partnerName: string; code: string; via: string; guest: string; items: string;
  firstDate: string; lastDate: string; total: number; discount: number; commission: number; createdAt: string;
  payoutAt?: string; payoutRef?: string; status: SaleStatus;
};
type Row = { booking_id: string; partner_id: string; partner_name: string; code: string; via: string; guest: string; items: string; first_date: string; last_date: string;
  total: number; discount: number; commission: number; created_at: string; payout_at: string | null; payout_ref: string | null; bstatus: string | null };

const today = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10); // Dubai date
/** Earned only after the trip is over; nothing for unpaid or cancelled bookings. */
function statusOf(r: Row): SaleStatus {
  if (r.bstatus === 'cancelled') return 'cancelled';
  if (!r.bstatus || r.bstatus === 'pending_payment' || r.bstatus === 'verifying') return 'awaiting_payment';
  if (r.payout_at) return 'paid_out';
  return r.last_date < today() ? 'earned' : 'upcoming';
}
const toSale = (r: Row): PartnerSale => ({
  bookingId: r.booking_id, partnerId: r.partner_id, partnerName: r.partner_name, code: r.code, via: r.via, guest: r.guest, items: r.items,
  firstDate: r.first_date, lastDate: r.last_date, total: r.total, discount: r.discount, commission: r.commission, createdAt: r.created_at,
  payoutAt: r.payout_at ?? undefined, payoutRef: r.payout_ref ?? undefined, status: statusOf(r),
});

export async function listSales(env: Env, partnerId?: string): Promise<PartnerSale[]> {
  const d = await db(env);
  if (!d) return [];
  const sql = `SELECT s.*, b.status AS bstatus FROM partner_sales s LEFT JOIN ov_bookings b ON b.id = s.booking_id
    ${partnerId ? 'WHERE s.partner_id = ?' : ''} ORDER BY s.created_at DESC LIMIT 1000`;
  const q = partnerId ? d.prepare(sql).bind(partnerId) : d.prepare(sql);
  return (await q.all<Row>()).results.map(toSale);
}

export function totals(sales: PartnerSale[]) {
  const sum = (st: SaleStatus) => r2(sales.filter((s) => s.status === st).reduce((a, s) => a + s.commission, 0));
  return { upcoming: sum('upcoming'), earned: sum('earned'), paidOut: sum('paid_out'), bookings: sales.filter((s) => s.status !== 'awaiting_payment' && s.status !== 'cancelled').length };
}

/** Admin: mark earned sales as paid out (only trips that are over and not cancelled). */
export async function markPaidOut(env: Env, bookingIds: string[], ref: string) {
  const d = await db(env);
  if (!d || !bookingIds.length) return 0;
  const sales = (await listSales(env)).filter((s) => bookingIds.includes(s.bookingId) && s.status === 'earned');
  const at = new Date().toISOString();
  for (const s of sales) await d.prepare('UPDATE partner_sales SET payout_at = ?, payout_ref = ? WHERE booking_id = ?').bind(at, ref.slice(0, 120), s.bookingId).run();
  return sales.length;
}
