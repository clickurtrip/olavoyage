// Real bookings: the site prices the cart, ClickUrTrip (Bubble) keeps the books, Nomod takes the money.
//  1. booking_create  → ov_booking_create (Query + Quotation, office Ola Voyage) + ov_booking_add_item per activity
//                       (Add To Quote lines with the website price; costs from ClickUrTrip's own formulas).
//  2. payment_link    → ov_payment_link_create (Nomod checkout from the Ola Voyage account, amount = Quotation total).
//  3. payment_verify  → ov_payment_verify: asks Nomod; when paid, Bubble runs ClickUrTrip's Online-Booking-Confirm
//                       (confirmed file, receipt in the "Nomod" ledger, invoice, tickets). Called from the return page
//                       and from Nomod's webhook; a database lock makes sure only one call confirms.
// The site keeps its own copy of each booking (D1) for "My bookings" and the guest's emails.
import type { ActivityQuote, Booking, BookingItem, CartItem, GuestDetails, PackageQuote } from '../../shared/types';
import { BubbleError, callBubble } from './bubble';
import type { D1Like, Env } from './env';
import { packageQuote } from './package-pricing';
import { checkTimes, quoteWithBook, serviceTimes, type BookLine } from './live-activities';
import { transferData, transferLegs, type TransferLeg } from './live-transfers';
import { activityCostEstimate, findPartner, recordSale, split, type Partner } from './partners';

const TABLE = `CREATE TABLE IF NOT EXISTS ov_bookings (
  id TEXT PRIMARY KEY, uid TEXT NOT NULL, email TEXT NOT NULL, quote_id TEXT NOT NULL, checkouts TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`;

type Row = { id: string; uid: string; email: string; quote_id: string; checkouts: string; status: string; data: string; updated_at: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const now = () => new Date().toISOString();
/** ClickUrTrip stores calendar dates as midnight India time. */
const bubbleDate = (iso: string) => `${iso}T00:00:00+05:30`;

const COUNTRY_CODES: Record<string, string> = {
  'united arab emirates': 'AE', 'united kingdom': 'GB', india: 'IN', 'united states': 'US', germany: 'DE', france: 'FR', italy: 'IT',
  spain: 'ES', netherlands: 'NL', 'saudi arabia': 'SA', kenya: 'KE', pakistan: 'PK', philippines: 'PH', russia: 'RU', china: 'CN',
  australia: 'AU', canada: 'CA',
};

async function db(env: Env): Promise<D1Like> {
  if (!env.ADMIN_DB) throw new Error('Bookings database (ADMIN_DB) is not set up.');
  await env.ADMIN_DB.prepare(TABLE).run();
  return env.ADMIN_DB;
}

async function save(d: D1Like, b: Booking, extra: { uid: string; email: string; quoteId: string; checkouts?: string[] }) {
  await d
    .prepare(`INSERT INTO ov_bookings (id, uid, email, quote_id, checkouts, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data, checkouts = excluded.checkouts, updated_at = excluded.updated_at`)
    .bind(b.id, extra.uid, extra.email, extra.quoteId, JSON.stringify(extra.checkouts ?? []), b.status, JSON.stringify(b), b.createdAt, now())
    .run();
}

const load = async (d: D1Like, id: string) => d.prepare('SELECT * FROM ov_bookings WHERE id = ?').bind(id).first<Row>();

// ---------- 1. Create ----------

export async function liveBookingCreate(
  env: Env,
  p: { uid: string; email: string; items: CartItem[]; guest: GuestDetails; coupon?: string; via?: string; source?: string; attribution?: string },
): Promise<Booking | { error: string }> {
  // The only codes are BnB partner codes (a typed code always wins over a partner link: the link just fills the box).
  const partner = p.coupon?.trim() ? await findPartner(env, { code: p.coupon }) : null;
  if (p.coupon?.trim() && !partner) return { error: 'This code is not valid. Please check it, or remove it to continue.' };
  const pk = p.items.filter((i) => i.kind === 'package');
  if (pk.length) {
    if (p.items.length > 1) return { error: 'Please book a holiday package on its own: remove the other items from your cart, or book them separately.' };
    return packageBookingCreate(env, { ...p, item: pk[0], partner });
  }

  // Price every line again on the server (never trust the browser) and collect what ClickUrTrip needs.
  const lines: { item: CartItem; q: ActivityQuote; book: BookLine; total: number }[] = [];
  const rides: { item: CartItem; legs: TransferLeg[]; total: number }[] = [];
  const td = p.items.some((i) => i.kind === 'transfer') ? await transferData(env) : null;
  for (const i of p.items) {
    if (i.kind === 'transfer') {
      if (!td) return { error: 'Transfers cannot be booked online right now. Please chat with us or email info@olavoyage.ae.' };
      const t = await transferLegs(env, td, i);
      if ('error' in t) return { error: `${i.title}: ${t.error}` };
      rides.push({ item: i, ...t });
      continue;
    }
    const r = await quoteWithBook(env, { activityId: i.refId, optionId: i.optionId ?? '', transferId: i.transferId ?? 'direct', areaId: i.areaId, date: i.date, ...i.pax });
    if (!r?.q.available || !r.book) return { error: `${i.title}: ${r?.q.note ?? 'not available any more.'}` };
    const bad = checkTimes(r.q, i);
    if (bad) return { error: `${i.title}: ${bad}` };
    const b = r.book;
    lines.push({ item: i, q: r.q, book: b, total: r2(b.adultSell * b.adults + b.childSell * b.children) });
  }

  const dates = p.items.flatMap((i) => (i.kind === 'transfer' && i.returnDate ? [i.date, i.returnDate] : [i.date])).sort();
  const g = p.guest;
  const guestName = `${g.firstName} ${g.lastName}`.trim();
  const created = await callBubble<{ quoteId?: string; fileNo?: string }>(env, 'ov_booking_create', {
    email: p.email, guest_name: guestName, mobile: g.mobile.replace(/\D/g, ''), country_code: COUNTRY_CODES[g.country.trim().toLowerCase()] ?? '',
    start_date: bubbleDate(dates[0]), end_date: bubbleDate(dates[dates.length - 1]),
    adults: Math.max(...lines.map((l) => l.book.adults), ...rides.map((r) => r.item.pax.adults)),
    children: Math.max(...lines.map((l) => l.book.children), ...rides.map((r) => r.item.pax.children)),
    infants: Math.max(...lines.map((l) => l.book.infants), ...rides.map((r) => r.item.pax.infants ?? 0)),
    note: g.requests ?? '', source: p.source ?? 'olavoyage.ae', attribution: p.attribution ?? '',
    // A transfer-only booking becomes a Transfer query (its own number series); anything else stays an Activity query.
    service: lines.length ? undefined : 'Transfer',
  });
  if (!created?.quoteId || !created.fileNo) return { error: "We couldn't create your booking. Please try again." };

  const items: BookingItem[] = [];
  const margin: MarginLine[] = [];
  let n = 0;
  for (const { item: i, q, book: b, total } of lines) {
    const gi = g.items[i.key] ?? {};
    const st = serviceTimes(q, i);
    const note = [
      i.time ? `Time: ${i.time}` : '',
      i.pickupTime ? `Pickup time: ${i.pickupTime}` : '',
      i.returnTime ? `Return time: ${i.returnTime}` : '',
      gi.pickup ? `Pickup: ${gi.pickup}${gi.pickupPlaceId && gi.pickupLat != null ? ` (map ${gi.pickupLat.toFixed(5)},${gi.pickupLng?.toFixed(5)})` : ''}` : '',
      gi.flight ? `Flight: ${gi.flight}` : '',
    ].filter(Boolean).join('\n');
    const r = await callBubble<{ lineId?: string; sell?: number; cost?: number }>(env, 'ov_booking_add_item', {
      quote: created.quoteId, activity: b.activityId, rate: b.rateId, transfer_type: b.transferType, date: bubbleDate(i.date),
      total_pax: b.adults + b.children, adults: b.adults, children: b.children, infants: b.infants,
      transfer_rate: b.transferRateId, transfer_legs: b.legs ?? 1, pickup_area: b.areaId, vehicle: b.vehicleId, vehicle_count: b.cars ?? (b.vehicleId ? 1 : undefined),
      adult_sell: b.adultSell, child_sell: b.childSell,
      pickup_location: gi.pickupId && !gi.pickupId.startsWith('loc_') ? gi.pickupId : undefined, pickup_note: note,
      // ClickUrTrip shows times as India-time clock readings (like its dates), so 10:00 is sent as 10:00+05:30.
      start_time: st.start ? `${i.date}T${st.start}:00+05:30` : undefined,
      end_time: st.end ? `${i.date}T${st.end}:00+05:30` : undefined,
      slot: st.slot,
    });
    if (!r?.lineId) return { error: "We couldn't add every item to your booking. Please try again." };
    const sell = r2(r.sell ?? total);
    margin.push({ kind: 'activity', lineId: r.lineId, sell, cost: Number(r.cost) > 0 ? Number(r.cost) : activityCostEstimate(sell) });
    n += 1;
    items.push({
      id: `${created.fileNo}-${n}`, kind: 'activity', title: i.title, url: i.url, image: i.image, date: i.date, time: i.time,
      summary: [i.optionName, i.transferName, [`${b.adults} adult${b.adults > 1 ? 's' : ''}`, b.children ? `${b.children} child${b.children > 1 ? 'ren' : ''}` : ''].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
      status: 'confirmed', price: { amount: r2(r.sell ?? total), currency: 'AED' },
    });
  }

  for (const { item: i, legs, total } of rides) {
    const gi = g.items[i.key] ?? {};
    const sells: number[] = [];
    for (const l of legs) {
      const note = [
        l.back ? 'Return leg' : '',
        l.time ? `Pickup time: ${l.time}` : '',
        !l.back && i.returnDate && legs.length === 1 ? `Return: ${i.returnDate}${i.returnTime ? ` ${i.returnTime}` : ''}` : '',
        gi.flight ? `Flight: ${gi.flight}` : '',
        gi.pickup ? `Pickup: ${gi.pickup}` : '',
        gi.dropoff ? `Drop-off: ${gi.dropoff}` : '',
        `${i.bags ?? 0} bags${i.handBags ? `, ${i.handBags} hand bags` : ''}${i.childSeats ? `, ${i.childSeats} child seats` : ''}`,
      ].filter(Boolean).join('\n');
      const r = await callBubble<{ lineId?: string; sell?: number; cost?: number }>(env, 'ov_booking_add_transfer', {
        quote: created.quoteId, transfer_rate: l.rateId, transfer_type: l.transferType,
        date: l.time ? `${l.date}T${l.time}:00+05:30` : bubbleDate(l.date),
        pickup_area: l.pickupArea, drop_area: l.dropArea, pickup_location: l.pickupLocation, vehicle: l.vehicleId, vehicle_count: l.vehicleId ? 1 : undefined,
        adults: l.adults, children: l.children, infants: l.infants,
        sell: l.sell, unit_sell: l.unitSell, adult_sell: l.adultSell, child_sell: l.childSell, note,
      });
      if (!r?.lineId) return { error: "We couldn't add every item to your booking. Please try again." };
      sells.push(r.sell ?? l.sell);
      margin.push({ kind: 'transfer', lineId: r.lineId, sell: r.sell ?? l.sell, cost: Number(r.cost) > 0 ? Number(r.cost) : l.cost });
    }
    n += 1;
    const { adults, children } = i.pax;
    items.push({
      id: `${created.fileNo}-${n}`, kind: 'transfer', title: i.title, url: i.url, image: i.image, date: i.date, time: i.time,
      summary: [i.fromName && i.toName ? `${i.fromName} → ${i.toName}` : '', i.returnDate ? `Return ${i.returnDate}` : '',
        [`${adults} adult${adults > 1 ? 's' : ''}`, children ? `${children} child${children > 1 ? 'ren' : ''}` : ''].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
      status: 'confirmed', price: { amount: r2(sells.reduce((s, x) => s + x, 0) || total), currency: 'AED' },
    });
  }

  const booking: Booking = {
    id: created.fileNo, createdAt: now(), status: 'pending_payment', firstDate: dates[0], lastDate: dates[dates.length - 1],
    items, total: { amount: r2(items.reduce((s, x) => s + x.price.amount, 0)), currency: 'AED' }, paid: false,
    expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
    lead: { name: guestName, email: p.email, mobile: g.mobile },
  };
  if (partner) {
    const e = await applyPartner(env, created.quoteId, booking, partner, margin, p.via);
    if (e) return e;
  }
  await save(await db(env), booking, { uid: p.uid, email: p.email, quoteId: created.quoteId });
  return booking;
}

type MarginLine = { kind: string; lineId?: string; sell: number; cost: number };

/**
 * BnB partner: splits each line's margin (website price − B2B price) into the guest's discount and the partner's
 * commission, writes both on the ClickUrTrip lines and the Quotation (Referrer, discount, commission, new total that
 * Nomod will charge), lowers the booking total, and records the sale for the partner area.
 */
async function applyPartner(env: Env, quoteId: string, b: Booking, partner: Partner, lines: MarginLine[], via?: string): Promise<{ error: string } | null> {
  let discount = 0;
  let commission = 0;
  for (const l of lines) {
    const s = split(l.kind, l.sell, l.cost, partner.share);
    discount += s.discount;
    commission += s.commission;
    if (l.lineId) await callBubble(env, 'ov_line_set_partner', { line: l.lineId, discount: s.discount, commission: s.commission });
  }
  discount = r2(discount);
  commission = r2(commission);
  const total = r2(b.total.amount - discount);
  const r = await callBubble<{ ok?: boolean }>(env, 'ov_booking_set_partner', { quote: quoteId, partner: partner.id, discount, commission, total }).catch(() => null);
  if (!r) return { error: "We couldn't apply the partner code. Please try again, or remove the code to continue." };
  b.total = { amount: total, currency: b.total.currency };
  if (discount > 0) b.discount = { amount: discount, currency: b.total.currency };
  b.partner = { code: partner.code, name: partner.name };
  await recordSale(env, b, partner, via ?? 'code', discount, commission).catch(() => undefined);
  return null;
}

/** A holiday package: one Package query (PQ-) in ClickUrTrip with the total to pay. Staff book the hotels and services after payment. */
async function packageBookingCreate(
  env: Env,
  p: { uid: string; email: string; item: CartItem; guest: GuestDetails; source?: string; attribution?: string; via?: string; partner?: Partner | null },
): Promise<Booking | { error: string }> {
  const i = p.item;
  const rooms = i.rooms ?? { rooms: 1, adults: i.pax.adults, childrenWithBed: i.pax.children, childrenNoBed: 0, infants: i.pax.infants ?? 0 };
  const q = (await packageQuote(env, { packageId: i.refId, date: i.date, ...rooms, removed: i.removed, added: i.added })) as (PackageQuote & { cost?: number }) | null;
  if (!q?.available || !q.total) return { error: `${i.title}: ${q?.note ?? 'needs a price check. Please send a request from the package page.'}` };
  const nights = Number(/(\d+)\s*night/i.exec(q.lines[0]?.label ?? '')?.[1]) || Number(/(\d+)/.exec(i.optionName ?? '')?.[1]) || 0;
  const end = new Date(Date.parse(`${i.date}T00:00:00Z`) + nights * 86400_000).toISOString().slice(0, 10);
  const g = p.guest;
  const guestName = `${g.firstName} ${g.lastName}`.trim();
  const children = rooms.childrenWithBed + rooms.childrenNoBed;
  const created = await callBubble<{ quoteId?: string; fileNo?: string }>(env, 'ov_booking_create', {
    email: p.email, guest_name: guestName, mobile: g.mobile.replace(/\D/g, ''), country_code: COUNTRY_CODES[g.country.trim().toLowerCase()] ?? '',
    start_date: bubbleDate(i.date), end_date: bubbleDate(end), adults: rooms.adults, children, infants: rooms.infants,
    note: g.requests ?? '', source: p.source ?? 'olavoyage.ae', attribution: p.attribution ?? '', service: 'Package',
  });
  if (!created?.quoteId || !created.fileNo) return { error: "We couldn't create your booking. Please try again." };
  const opts = q.options ?? [];
  const note = [
    `Website package booking (pay online): ${i.title}`,
    `Start ${i.date}, ${rooms.rooms} room(s), ${rooms.adults} adult(s)${rooms.childrenWithBed ? `, ${rooms.childrenWithBed} child with bed` : ''}${rooms.childrenNoBed ? `, ${rooms.childrenNoBed} child no bed` : ''}${rooms.infants ? `, ${rooms.infants} infant(s)` : ''}`,
    ...q.lines.map((l) => `${l.label}: AED ${l.amount.toFixed(2)}`),
    `Total paid online: AED ${q.total.toFixed(2)}`,
    opts.some((o) => !o.optional && !o.chosen) ? `Removed: ${opts.filter((o) => !o.optional && !o.chosen).map((o) => o.title).join(', ')}` : '',
    opts.some((o) => o.optional && o.chosen) ? `Added: ${opts.filter((o) => o.optional && o.chosen).map((o) => o.title).join(', ')}` : '',
    'Book the hotels and services from the package after payment.',
  ].filter(Boolean).join('\n');
  const set = await callBubble<{ total?: number }>(env, 'ov_booking_set_package', { quote: created.quoteId, package: i.refId, total: q.total, cost: q.cost, note });
  if (!set || Math.abs(Number(set.total) - q.total) > 0.01) return { error: "We couldn't create your booking. Please try again." };
  const booking: Booking = {
    id: created.fileNo, createdAt: now(), status: 'pending_payment', firstDate: i.date, lastDate: end,
    items: [{
      id: `${created.fileNo}-1`, kind: 'package', title: i.title, url: i.url, image: i.image, date: i.date,
      summary: [i.optionName, `${rooms.rooms} room${rooms.rooms > 1 ? 's' : ''}`, `${rooms.adults} adult${rooms.adults > 1 ? 's' : ''}`, children ? `${children} child${children > 1 ? 'ren' : ''}` : ''].filter(Boolean).join(' · '),
      status: 'on_request', price: { amount: q.total, currency: 'AED' },
    }],
    total: { amount: q.total, currency: 'AED' }, paid: false,
    expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
    lead: { name: guestName, email: p.email, mobile: g.mobile },
  };
  if (p.partner) {
    const e = await applyPartner(env, created.quoteId, booking, p.partner, [{ kind: 'package', sell: q.total, cost: Number(q.cost) || 0 }], p.via);
    if (e) return e;
  }
  await save(await db(env), booking, { uid: p.uid, email: p.email, quoteId: created.quoteId });
  return booking;
}

// ---------- 2. Payment link ----------

export async function livePaymentLink(env: Env, uid: string, id: string, origin: string): Promise<{ url?: string; paid?: boolean; error?: string } | null> {
  const d = await db(env);
  const row = await load(d, id);
  if (!row || row.uid !== uid) return null;
  const b = JSON.parse(row.data) as Booking;
  if (b.paid) return { paid: true };
  if (b.status === 'cancelled') return { error: 'This booking was cancelled.' };
  const [first, ...rest] = b.lead.name.split(' ');
  const body = {
    quote: row.quote_id, first_name: first || 'Guest', last_name: rest.join(' ') || first || 'Guest', email: row.email,
    phone: b.lead.mobile ? `+${b.lead.mobile.replace(/\D/g, '')}` : '',
    success_url: `${origin}/payment/return?booking=${encodeURIComponent(id)}`,
    failure_url: `${origin}/payment/return?booking=${encodeURIComponent(id)}&failed=1`,
    cancel_url: `${origin}/checkout?booking=${encodeURIComponent(id)}`,
  };
  let r: { url?: string; id?: string } | null;
  try {
    r = await callBubble<{ url?: string; id?: string }>(env, 'ov_payment_link_create', body);
  } catch (e) {
    // Nomod checks the phone number; a number it doesn't accept shouldn't stop the guest from paying.
    if (!(e instanceof BubbleError) || !/phone/i.test(e.message)) throw e;
    r = await callBubble<{ url?: string; id?: string }>(env, 'ov_payment_link_create', { ...body, phone: '' });
  }
  if (!r?.url || !r.id) return { error: "We couldn't open the payment page. Please try again." };
  const checkouts = [...(JSON.parse(row.checkouts) as string[]), r.id].slice(-10);
  await d.prepare('UPDATE ov_bookings SET checkouts = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(checkouts), now(), id).run();
  return { url: r.url };
}

// ---------- 3. Verify (return page + webhook) ----------

export async function livePaymentVerify(env: Env, id: string, uid?: string): Promise<{ paid: boolean; first: boolean; booking: Booking; email: string } | null> {
  const d = await db(env);
  const row = await load(d, id);
  if (!row || (uid && row.uid !== uid)) return null;
  let b = JSON.parse(row.data) as Booking;
  if (b.paid) return { paid: true, first: false, booking: b, email: row.email };

  // Only one caller at a time asks Nomod and confirms (the return page and the webhook often arrive together).
  const stale = new Date(Date.now() - 60_000).toISOString();
  const lock = await d
    .prepare(`UPDATE ov_bookings SET status = 'verifying', updated_at = ? WHERE id = ? AND (status = 'pending_payment' OR (status = 'verifying' AND updated_at < ?)) RETURNING id`)
    .bind(now(), id, stale)
    .first<{ id: string }>();
  if (!lock) return { paid: false, first: false, booking: b, email: row.email };

  let paidWith: { id: string; amount: number } | null = null;
  try {
    for (const checkout of (JSON.parse(row.checkouts) as string[]).reverse()) {
      const r = await callBubble<{ status?: string; amount?: number; total?: number }>(env, 'ov_payment_verify', { quote: row.quote_id, checkout_id: checkout });
      if ((r?.status ?? '').toLowerCase() === 'paid') {
        paidWith = { id: checkout, amount: Number(r?.amount) || b.total.amount };
        break;
      }
    }
  } finally {
    if (!paidWith) await d.prepare(`UPDATE ov_bookings SET status = 'pending_payment', updated_at = ? WHERE id = ?`).bind(now(), id).run();
  }
  if (!paidWith) return { paid: false, first: false, booking: b, email: row.email };

  b = {
    // Packages stay "on request" until staff have booked the hotels (they confirm within 24 h, or refund in full).
    ...b, paid: true, status: b.items.some((it) => it.kind === 'package') ? 'on_request' : 'confirmed', expiresAt: undefined,
    payment: { id: paidWith.id, method: 'Card', amount: paidWith.amount, currency: b.total.currency, paidAt: now() },
    items: b.items.map((it) => ({ ...it, status: it.kind === 'package' ? 'on_request' : 'confirmed' })),
  };
  await save(d, b, { uid: row.uid, email: row.email, quoteId: row.quote_id, checkouts: JSON.parse(row.checkouts) });
  return { paid: true, first: true, booking: b, email: row.email };
}

// ---------- My bookings ----------

export async function liveBookingsList(env: Env, uid: string): Promise<Booking[]> {
  const { results } = await (await db(env)).prepare('SELECT data FROM ov_bookings WHERE uid = ? ORDER BY created_at DESC LIMIT 50').bind(uid).all<{ data: string }>();
  return results.map((r) => JSON.parse(r.data) as Booking);
}

export async function liveBookingDetail(env: Env, uid: string, id: string): Promise<Booking | null> {
  const row = await load(await db(env), id);
  return row && row.uid === uid ? (JSON.parse(row.data) as Booking) : null;
}

/** File numbers look like SQ-26114438 (ClickUrTrip) or OV-… (older sample bookings). */
export const isBookingRef = (s: string) => /^[A-Z]{1,4}-?\d{6,10}$/.test(s);
