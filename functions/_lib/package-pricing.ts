// Live package pricing from ClickUrTrip's rate tables (Bubble endpoint ov_package_rates, one cached call per package).
// Hotels: every night is priced on its own with the cheapest active rate for the line's hotel + room type + meal plan
//   valid that night (blackouts and min/max nights respected). Cost per night =
//   rooms × room rate + extra beds + children with bed + children without bed, plus hotel tax % and tourism fee
//   (per room per night) when the rate says they are not included, then the hotel markup % of the
//   "OlaVoyage.ae packages" markup record.
// Transfers: the transfer rate saved on the line, at the website's selling price (only rates with OlaVoyage.ae in
//   Selling Channels are visible), plus the transfer markup %.
// Activities: the same selling price as the activity page (ticket, shared or private pickup), plus the activity markup %.
// Anything without a rate makes the quote "on request": the guest sends a request and our team confirms the price.
import type { PackageOption, PackageQuote, PriceLine, Rooms } from '../../shared/types';
import { callBubble } from './bubble';
import { cached } from './cache';
import type { Env } from './env';
import { snapshot, SNAPSHOT_AGE } from './snapshot';

import { quoteWithBook, rawActivities } from './live-activities';
import { transferData } from './live-transfers';

type RawRoomRate = {
  id: string; room: number; eb: number; cwb: number; cnb: number; from: string; till: string; tax: number; taxInc: string;
  tt: number; ttInc: string; minN: number; maxN: number; meal: string; on: string; del: string; cur: string; bo: [string, string][];
};
type RawLine = {
  id: string; svc: string; opt: string; sort: number; nights: number; city: string; hotel: string; area: string; hotelName: string;
  meal: string; mealName: string; roomName: string; occ: [number, number, number, number, number]; rates: RawRoomRate[];
  act: string; actOpt: string; tt: string; tr: string; extra: string;
};
type RawRates = { id: string; lines: RawLine[]; markup: { hotel: number; transfer: number; activity: number } };

const CUR = 'AED';
/** Supplier currencies we can convert. Anything else is priced "on request". */
const TO_AED: Record<string, number> = { AED: 1, USD: 3.6725 };
const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (n: unknown) => (Number(n) > 0 ? Number(n) : 0);
/** Bubble stores dates as UTC instants of the app's midnight (UTC+5:30); this gives the calendar day. */
const localDay = (iso: string) => (iso ? new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10) : '');
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const kindOf = (svc: string) => (/hotel/i.test(svc) ? 'hotel' : /transfer/i.test(svc) ? 'transfer' : /activ|sightseeing|tour/i.test(svc) ? 'activity' : 'extra');
const yes = (v: string) => v === 'yes';

export const packageRates = (env: Env, id: string): Promise<RawRates | null> =>
  cached('bubble_package_rates', { id, v: 2 }, () => snapshot(env, `ov_package_rates:v1:${id}`, SNAPSHOT_AGE.prices, async () => {
    try {
      const r = await callBubble<RawRates>(env, 'ov_package_rates', { pkg: id });
      return r?.id ? { ...r, lines: [...(r.lines ?? [])].sort((a, b) => a.sort - b.sort) } : null;
    } catch {
      return null;
    }
  }));

// ---------- Names for the customise list ----------

async function lineTitles(env: Env, lines: RawLine[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const acts = lines.some((l) => l.act) ? await rawActivities(env).catch(() => []) : [];
  const tr = lines.some((l) => l.tr) ? await transferData(env) : null;
  for (const l of lines) {
    const k = kindOf(l.svc);
    if (k === 'activity') out[l.id] = acts.find((a) => a.id === l.act)?.name?.trim() || `Tour in ${l.city || 'the city'}`;
    else if (k === 'transfer') {
      const r = tr?.rates.find((x) => x.id === l.tr);
      const from = r ? tr!.areas[r.from[0]]?.name : '';
      const to = r ? tr!.areas[r.to[0]]?.name : '';
      const how = /disposal/i.test(l.tt) ? 'Private car with driver' : /shar|sic/i.test(l.tt) ? 'Shared transfer' : 'Private transfer';
      out[l.id] = from && to ? `${how}: ${from} → ${to}` : `${how}${l.city ? ` in ${l.city}` : ''}`;
    } else if (k === 'extra') out[l.id] = `Extra service${l.city ? ` in ${l.city}` : ''}`;
  }
  return out;
}

// ---------- Pricing ----------

type Priced = { amount: number } | { missing: string };

function priceHotel(l: RawLine, start: string, rooms: Rooms): Priced {
  const nights = Math.max(1, l.nights || 1);
  const [adultsAllowed, ebAllowed, cwbAllowed, cnbAllowed] = l.occ ?? [2, 0, 0, 0, 0];
  const base = Math.max(1, Math.min(2, adultsAllowed || 2));
  const extraAdults = Math.max(0, rooms.adults - base * rooms.rooms);
  if (rooms.adults < rooms.rooms) return { missing: 'Each room needs at least one adult.' };
  if (extraAdults > ebAllowed * rooms.rooms) return { missing: `${l.hotelName}: these rooms can't take that many adults.` };
  if (rooms.childrenWithBed > cwbAllowed * rooms.rooms && rooms.childrenWithBed > 0) return { missing: `${l.hotelName}: children with bed on request.` };
  if (rooms.childrenNoBed > cnbAllowed * rooms.rooms && rooms.childrenNoBed > 0) return { missing: `${l.hotelName}: children without bed on request.` };
  const usable = (l.rates ?? []).filter((r) => yes(r.on) && !yes(r.del) && (!l.meal || r.meal === l.meal) && TO_AED[r.cur || 'AED']
    && (!r.minN || nights >= r.minN) && (!r.maxN || nights <= r.maxN));
  let total = 0;
  for (let i = 0; i < nights; i++) {
    const day = addDays(start, i);
    let best = 0;
    for (const r of usable) {
      if (localDay(r.from) > day || (r.till && localDay(r.till) < day)) continue;
      if ((r.bo ?? []).some(([a, b]) => localDay(a) <= day && day <= localDay(b))) continue;
      if (!(r.room > 0)) continue;
      let night = rooms.rooms * r.room + extraAdults * pos(r.eb) + rooms.childrenWithBed * pos(r.cwb) + rooms.childrenNoBed * pos(r.cnb);
      if (!yes(r.taxInc) && r.tax > 0) night *= 1 + r.tax / 100;
      if (!yes(r.ttInc) && r.tt > 0) night += r.tt * rooms.rooms;
      night *= TO_AED[r.cur || 'AED'];
      if (!best || night < best) best = night;
    }
    if (!best) return { missing: `${l.hotelName}: no rate for ${day}.` };
    total += best;
  }
  return { amount: total };
}

async function priceTransfer(env: Env, l: RawLine, rooms: Rooms): Promise<Priced> {
  const d = l.tr ? await transferData(env) : null;
  const r = d?.rates.find((x) => x.id === l.tr);
  if (!r) return { missing: 'Transfer on request.' };
  const adults = rooms.adults;
  const children = rooms.childrenWithBed + rooms.childrenNoBed;
  if (/shar|sic|seat/i.test(r.type)) {
    const p = pos(r.adult) * adults + (pos(r.child) || pos(r.adult)) * children;
    return p ? { amount: p } : { missing: 'Transfer on request.' };
  }
  const seats = Math.max(0, ...r.vehicles.map((v) => v.pax || 0));
  const cars = seats ? Math.ceil((adults + children) / seats) : 1;
  return pos(r.unit) ? { amount: pos(r.unit) * cars } : { missing: 'Transfer on request.' };
}

async function priceActivity(env: Env, l: RawLine, date: string, rooms: Rooms, area: string): Promise<Priced> {
  if (!l.act || !l.actOpt) return { missing: 'Tour on request.' };
  const transferId = /shar|sic/i.test(l.tt) ? 'sic' : /priv|pvt/i.test(l.tt) ? 'pvt' : 'direct';
  const r = await quoteWithBook(env, {
    activityId: l.act, optionId: l.actOpt, transferId, areaId: area || undefined, date,
    adults: rooms.adults, children: rooms.childrenWithBed + rooms.childrenNoBed, infants: rooms.infants,
  }).catch(() => null);
  return r?.q.available && r.q.total > 0 ? { amount: r.q.total } : { missing: r?.q.note || 'Tour on request.' };
}

export type PackagePriceIn = Rooms & { packageId: string; date: string; removed?: string[]; added?: string[] };

export async function packageQuote(env: Env, p: PackagePriceIn): Promise<PackageQuote | null> {
  const raw = await packageRates(env, p.packageId);
  if (!raw) return null;
  const titles = await lineTitles(env, raw.lines);
  const removed = new Set(p.removed ?? []);
  const added = new Set(p.added ?? []);
  const options: PackageOption[] = raw.lines
    .filter((l) => kindOf(l.svc) !== 'hotel')
    .map((l) => ({ id: l.id, kind: kindOf(l.svc) as PackageOption['kind'], title: titles[l.id], optional: yes(l.opt), chosen: yes(l.opt) ? added.has(l.id) : !removed.has(l.id) }));
  const base: PackageQuote = { packageId: p.packageId, date: p.date, available: false, currency: CUR, lines: [], total: 0, options };
  if (!p.date) return { ...base, note: 'Pick a start date to see the price.' };

  const mk = raw.markup ?? { hotel: 0, transfer: 0, activity: 0 };
  const lines: PriceLine[] = [];
  const missing: string[] = [];
  let offset = 0;
  const firstArea: Record<string, string> = {};
  for (const l of raw.lines) if (kindOf(l.svc) === 'hotel' && l.area && !firstArea[l.city]) firstArea[l.city] = l.area;
  const anyArea = Object.values(firstArea)[0] ?? '';
  let hotelTotal = 0;
  let cost = 0;
  for (const l of raw.lines) {
    const k = kindOf(l.svc);
    if (k === 'hotel') {
      const start = addDays(p.date, offset);
      offset += Math.max(1, l.nights || 1);
      if (yes(l.opt)) continue;
      const r = priceHotel(l, start, p);
      if ('missing' in r) missing.push(r.missing);
      else {
        hotelTotal += r.amount * (1 + pos(mk.hotel));
        cost += r.amount;
      }
      continue;
    }
    const chosen = options.find((o) => o.id === l.id)?.chosen;
    if (!chosen) continue;
    const r = k === 'transfer' ? await priceTransfer(env, l, p)
      : k === 'activity' ? await priceActivity(env, l, addDays(p.date, Math.min(1, offset || 1)), p, firstArea[l.city] || anyArea)
      : { missing: 'Extra service on request.' };
    if ('missing' in r) missing.push(`${titles[l.id]}: ${r.missing}`);
    else {
      lines.push({ label: titles[l.id], amount: r2(r.amount * (1 + pos(k === 'transfer' ? mk.transfer : mk.activity))) });
      cost += r.amount;
    }
  }
  if (hotelTotal) lines.unshift({ label: `Hotels · ${offset} night${offset > 1 ? 's' : ''}`, amount: r2(hotelTotal) });
  const total = r2(lines.reduce((s, x) => s + x.amount, 0));
  if (missing.length || !total)
    return { ...base, onRequest: true, note: "Some parts need a live check. Send a request and we'll confirm the price, usually within a few hours.", missing };
  // cost = before the package markup (activities are already at their website price). Kept off the browser.
  return { ...base, available: true, lines, total, cost: r2(cost) } as PackageQuote;
}

/** Cheapest price per person for 2 adults in 1 room over the next weeks (shown as "from"). */
export async function packageFromPrice(env: Env, id: string, startOffsetDays = 14): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  let best = 0;
  for (let w = 0; w < 8; w++) {
    const q = await packageQuote(env, { packageId: id, date: addDays(today, startOffsetDays + w * 7), rooms: 1, adults: 2, childrenWithBed: 0, childrenNoBed: 0, infants: 0 });
    if (q?.available && (!best || q.total < best)) best = q.total;
  }
  return best ? Math.ceil(best / 2) : 0;
}
