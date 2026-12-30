// Transfers from ClickUrTrip (Bubble "Transfer Rates").
// One cached call (ov_transfer_data) brings every rate that has OlaVoyage.ae in Selling Channels, is active,
// not deleted and still valid, with its pickup / drop-off areas, cars and prices. Searching then costs no Bubble calls.
// Price = the rate's Min Selling price: per car for private transfers, per adult / child for shared ones.
import type { CartItem, CountryCode, Place, PricedItem, TransferRoute, TransferSearch, TransferResult, VehicleClass, VehicleOption } from '../../shared/types';
import { callBubble } from './bubble';
import { cached } from './cache';
import type { Env } from './env';
import { snapshot, SNAPSHOT_AGE } from './snapshot';

import { livePickupLocations } from './pickup';

type RawVehicle = { id: string; name: string; pax: number; paxBags: number; bags: number; img?: string };
type RawRate = {
  id: string; svc: string; type: string; trip: string; from: string[]; to: string[];
  unit: number; adult: number; child: number; cu?: number; ca?: number; cc?: number; maxHr: number; sicMin: number; sicMax: number;
  validFrom: string; validTill: string; seasons: { from: string; to: string }[]; vehicles: RawVehicle[];
};
type RawArea = { id: string; name: string; city?: string; cc?: string };
type Data = { rates: RawRate[]; areas: Record<string, Place> };

const CUR = 'AED';
const IMG = '/images/vehicles';
// ClickUrTrip's service types: short codes (APT/LOT/ICT) or names ("Airport Transfers", "Intercity Transfers", "Attraction").
const SVC: Record<string, RegExp> = { airport: /\bAPT\b|airport/i, local: /\bLOT\b|local|attraction|city/i, intercity: /\bICT\b|intercity|inter-city/i };
const svcIs = (r: RawRate, mode: string) => (SVC[mode] ?? SVC.airport).test(String(r.svc ?? ''));

const AIRPORT = /airport|terminal|\b(dxb|dwc|auh|shj|rkt)\b/i;
function airportCode(name: string): string | undefined {
  const n = name.toLowerCase();
  if (/dwc|al maktoum|world central/.test(n)) return 'DWC';
  if (/abu dhabi/.test(n)) return 'AUH';
  if (/sharjah/.test(n)) return 'SHJ';
  if (/ras al khaimah|rak/.test(n)) return 'RKT';
  if (/dubai|dxb|terminal/.test(n)) return 'DXB';
  return undefined;
}
const cc = (v?: string): CountryCode => (String(v ?? '').toUpperCase().startsWith('KE') ? 'KE' : 'AE');
const day = (v: string) => String(v ?? '').slice(0, 10);

function toPlace(a: RawArea): Place {
  const name = (a.name ?? '').trim();
  const isAirport = AIRPORT.test(name);
  return { id: a.id, name, type: isAirport ? 'airport' : 'area', code: isAirport ? airportCode(name) : undefined, city: (a.city ?? '').trim(), country: cc(a.cc) };
}

/** Null when ClickUrTrip has no transfer data yet (endpoint not deployed, or nothing marked for OlaVoyage.ae). */
export const transferData = (env: Env): Promise<Data | null> =>
  cached('bubble_transfer_data', { v: 2 }, () => snapshot(env, 'ov_transfer_data:v1', SNAPSHOT_AGE.prices, async () => {
    try {
      const r = await callBubble<{ rates?: RawRate[]; from?: RawArea[]; to?: RawArea[] }>(env, 'ov_transfer_data', {});
      const rates = (r?.rates ?? []).filter((x) => x?.id && x.from?.length && x.to?.length);
      if (!rates.length) return null;
      const areas: Record<string, Place> = {};
      for (const a of [...(r?.from ?? []), ...(r?.to ?? [])]) if (a?.id && a.name) areas[a.id] = toPlace(a);
      return { rates, areas };
    } catch {
      return null;
    }
  }));

// ---------- Places: areas and airports, plus ClickUrTrip's saved hotels (each tied to an area) ----------

const LOC = 'loc_';

export async function liveTransferPlaces(env: Env, d: Data): Promise<Place[]> {
  const out: Place[] = Object.values(d.areas);
  try {
    const { places } = await livePickupLocations(env);
    for (const p of places) {
      const area = d.areas[p.areaId];
      if (area && area.type !== 'airport') out.push({ id: LOC + p.id, name: `${p.name}, ${area.name}`, type: 'hotel', city: area.city, country: area.country });
    }
  } catch {
    /* hotels are a nice-to-have */
  }
  return out.sort((a, b) => (a.type === 'airport' ? 0 : 1) - (b.type === 'airport' ? 0 : 1) || a.name.localeCompare(b.name));
}

/** The area a chosen place belongs to (a hotel resolves to its area). */
async function areaOf(env: Env, d: Data, id: string): Promise<Place | null> {
  if (d.areas[id]) return d.areas[id];
  if (!id.startsWith(LOC)) return null;
  const { places } = await livePickupLocations(env);
  const p = places.find((x) => x.id === id.slice(LOC.length));
  return p ? d.areas[p.areaId] ?? null : null;
}

// ---------- Search ----------

const isShared = (r: RawRate) => /shar|sic|seat/i.test(r.type);
const isPrivate = (r: RawRate) => /private|pvt/i.test(r.type);
const isReturn = (r: RawRate) => /^RT/i.test(r.trip ?? '');

function validOn(r: RawRate, date: string) {
  if (r.validFrom && date < day(r.validFrom)) return false;
  if (r.validTill && date > day(r.validTill)) return false;
  const s = (r.seasons ?? []).filter((x) => x?.from && x?.to);
  return !s.length || s.some((x) => date >= day(x.from) && date <= day(x.to));
}

function classOf(name: string, pax: number): VehicleClass {
  if (pax >= 15) return 'bus';
  if (pax >= 8) return 'van';
  if (/lexus|mercedes|bmw|audi|cadillac|escalade|s.?class|e.?class|business|luxury|vip|limo/i.test(name)) return 'business';
  if (pax >= 5 || /suv|gmc|yukon|tahoe|suburban|previa|carnival|land cruiser|patrol/i.test(name)) return 'suv';
  return 'standard';
}
// Neutral drawing per class, used until the Vehicle has a photo in ClickUrTrip (Vehicle → Images, first one wins).
const imageOf = (c: VehicleClass) => `${IMG}/${c === 'bus' ? 'bus' : c === 'van' ? 'van' : c === 'suv' ? 'suv' : 'car'}.svg`;
const photoOf = (cars: RawVehicle[]) => {
  const u = cars.map((v) => String(v.img ?? '').trim()).find(Boolean);
  return u ? (u.startsWith('//') ? `https:${u}` : u) : undefined;
};

const cityKey = (v: string) => String(v ?? '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 5);
/** For an area like "Dubai City" whose name is its own city, the city it stands for; else ''. */
function cityWide(d: Data, id: string): string {
  const a = d.areas[id];
  const m = a && /^(.+?)\s+city$/i.exec(a.name);
  return m && a.city && cityKey(m[1]) === cityKey(a.city) ? cityKey(a.city) : '';
}

const pos = (n: unknown) => (Number(n) > 0 ? Number(n) : 0);

type Search = TransferSearch & { adults?: number; children?: number };

export async function liveTransferSearch(env: Env, d: Data, s: Search): Promise<TransferResult | { error: string } | null> {
  if (s.mode === 'hourly')
    return { error: 'Half and full day cars with a driver are booked on request. Chat with us or email info@olavoyage.ae and we will send you a price quickly.' };
  const from = await areaOf(env, d, s.from);
  const to = await areaOf(env, d, s.to);
  if (!from || !to) return null;
  if (s.mode === 'airport' && (from.type === 'airport') === (to.type === 'airport'))
    return { error: 'For an airport transfer, either the pickup or the drop-off must be an airport.' };

  const date = s.date || new Date().toISOString().slice(0, 10);
  const retDate = s.returnDate || '';
  const withReturn = !!retDate;
  const pax = Math.max(1, Number(s.pax) || 1);
  const adults = s.adults ?? pax;
  const children = s.children ?? 0;
  const luggage = (Number(s.bags) || 0) + Math.ceil((Number(s.handBags) || 0) / 2);
  const mode = s.mode;

  // A rate's area matches exactly, or (only when no exact rate exists) through a city-wide area such as
  // "Dubai City", which in ClickUrTrip means anywhere in Dubai. Airports are never covered city-wide.
  let wide = false;
  const covers = (ids: string[], p: Place) =>
    ids.includes(p.id) || (wide && p.type !== 'airport' && !!p.city && ids.some((id) => cityWide(d, id) === cityKey(p.city)));
  const fits = (r: RawRate, a: Place, b: Place, on: string) =>
    svcIs(r, mode) && covers(r.from, a) && covers(r.to, b) && validOn(r, on);
  const key = (r: RawRate) => (isShared(r) ? 'shared' : r.vehicles.map((v) => v.id).sort().join('+') || r.id);
  const pool = d.rates.filter((r) => isPrivate(r) || isShared(r));
  // Rates for the way there, falling back to rates set up the other way round.
  // Per car: rates set up this way round win; otherwise the same car's rate the other way round is used.
  const either = (forward: RawRate[], reverse: RawRate[]) => {
    const have = new Set(forward.map(key));
    return [...forward, ...reverse.filter((r) => !have.has(key(r)))];
  };
  const ow = pool.filter((r) => !isReturn(r));
  const rts = pool.filter(isReturn);
  const match = () => ({
    there: either(ow.filter((r) => fits(r, from, to, date)), ow.filter((r) => fits(r, to, from, date))),
    back: withReturn ? either(ow.filter((r) => fits(r, to, from, retDate)), ow.filter((r) => fits(r, from, to, retDate))) : [],
    roundTrips: withReturn ? either(rts.filter((r) => fits(r, from, to, date)), rts.filter((r) => fits(r, to, from, date))) : [],
  });
  let m = match();
  if (!m.there.length && !m.roundTrips.length) {
    wide = true;
    m = match();
  }
  const { there, back, roundTrips } = m;
  if (!there.length && !roundTrips.length)
    return { error: `We don't have an online price from ${from.name} to ${to.name} yet. Chat with us or email info@olavoyage.ae and we will send you a price quickly.` };

  const fa = from.type === 'airport';
  const ta = to.type === 'airport';
  const result: TransferResult = {
    mode: s.mode, from, to, withReturn, childSeats: Math.max(0, Number(s.childSeats) || 0),
    waitingMin: fa ? 60 : 15, freeCancelHours: 24, options: [],
  };

  const priceOf = (r: RawRate) => (isShared(r) ? pos(r.adult) * adults + (pos(r.child) || pos(r.adult)) * children : pos(r.unit));
  const cheapest = (list: RawRate[]) => {
    const m = new Map<string, RawRate>();
    for (const r of list) if (priceOf(r) > 0 && (!m.has(key(r)) || priceOf(r) < priceOf(m.get(key(r))!))) m.set(key(r), r);
    return m;
  };
  const oneWay = cheapest(there);
  const backWay = cheapest(back);
  const rt = cheapest(roundTrips);

  const options: VehicleOption[] = [];
  for (const [k, r] of oneWay) {
    let amount = priceOf(r);
    let id = r.id;
    if (withReturn) {
      const both = rt.get(k);
      const b = backWay.get(k);
      if (both) [amount, id] = [priceOf(both), both.id];
      else if (b) [amount, id] = [amount + priceOf(b), `${r.id}~${b.id}`];
      else continue; // no price for the way back
    }
    if (isShared(r)) {
      if ((pos(r.sicMin) && pax < r.sicMin) || (pos(r.sicMax) && pax > r.sicMax)) continue;
      options.push({
        id, vehicleClass: 'bus', name: 'Shared transfer', models: 'Seat in a shared coach or van', image: photoOf(r.vehicles ?? []) ?? imageOf('bus'), pax: pos(r.sicMax) || pax, bags: pax,
        inclusions: ['Price per person', ...(fa ? ['Meet & greet at arrivals'] : []), ...(withReturn ? ['Return trip included'] : [])],
        price: { amount: Math.round(amount * 100) / 100, currency: CUR },
      });
      continue;
    }
    const cars = r.vehicles.filter((v) => v.name);
    const maxPax = Math.max(0, ...cars.map((v) => pos(v.pax)));
    const maxBags = Math.max(0, ...cars.map((v) => pos(v.bags) || pos(v.paxBags)));
    if (maxPax && pax > maxPax) continue;
    if (maxBags && luggage > maxBags) continue;
    const names = cars.map((v) => v.name.trim());
    const cls = classOf(names.join(' '), maxPax);
    options.push({
      id, vehicleClass: cls,
      name: { standard: 'Standard car', business: 'Business car', suv: 'SUV / minivan', van: 'Van', bus: 'Bus' }[cls],
      models: names.length ? `${names.slice(0, 3).join(', ')}${names.length > 3 ? ' or similar' : names.length > 1 ? '' : ' or similar'}` : 'Car with driver',
      image: photoOf(cars) ?? imageOf(cls), pax: maxPax || pax, bags: maxBags || luggage,
      inclusions: ['Price per car', ...(fa ? ['Meet & greet at arrivals', 'Flight tracking'] : []), ...(ta ? ['Drop-off at departures'] : []), ...(withReturn ? ['Return trip included'] : [])],
      price: { amount: Math.round(amount * 100) / 100, currency: CUR },
    });
  }
  options.sort((a, b) => a.price.amount - b.price.amount);
  if (options[0]) options[0].bestValue = true;
  result.options = options;
  return result;
}

// ---------- Cart ----------

export async function livePriceTransfer(env: Env, d: Data, i: CartItem): Promise<PricedItem> {
  const needs: PricedItem['needs'] = [];
  const res = await liveTransferSearch(env, d, {
    mode: i.mode ?? 'airport', from: i.fromId ?? '', to: i.toId ?? '', date: i.date, time: i.time ?? '',
    pax: i.pax.adults + i.pax.children, adults: i.pax.adults, children: i.pax.children,
    bags: i.bags ?? 0, handBags: i.handBags, childSeats: i.childSeats, returnDate: i.returnDate, returnTime: i.returnTime,
  });
  const ok = res && !('error' in res) ? res : null;
  const v = ok?.options.find((o) => o.id === i.refId);
  if (!ok || !v) return { key: i.key, error: 'This car is not available for your group any more.', needs };
  if (i.date <= new Date().toISOString().slice(0, 10)) return { key: i.key, error: 'Please choose a date from tomorrow.', needs };
  if (ok.from.type === 'airport' || ok.to.type === 'airport') needs.push('flight');
  if (ok.from.type !== 'airport') needs.push('pickup');
  if (ok.to.type !== 'airport') needs.push('dropoff');
  return { key: i.key, price: v.price, needs };
}

// ---------- Booking: one ClickUrTrip transfer line per leg ----------

export type TransferLeg = {
  rateId: string; transferType: 'Private Transfer' | 'Sharing Transfer'; date: string; time?: string;
  pickupArea: string; dropArea: string; pickupLocation?: string; vehicleId?: string;
  adults: number; children: number; infants: number;
  sell: number; unitSell?: number; adultSell?: number; childSell?: number; back: boolean;
  /** ClickUrTrip purchase cost of this leg (AED), for partner commission. Never sent to the browser. */
  cost: number;
};

/** Re-prices the item, then splits it into the lines ClickUrTrip keeps (way there, and way back when booked as two rates). */
export async function transferLegs(env: Env, d: Data, i: CartItem): Promise<{ legs: TransferLeg[]; total: number } | { error: string }> {
  const priced = await livePriceTransfer(env, d, i);
  if (!priced.price) return { error: priced.error ?? 'This car is not available any more.' };
  const from = await areaOf(env, d, i.fromId ?? '');
  const to = await areaOf(env, d, i.toId ?? '');
  if (!from || !to) return { error: 'This route is not available any more.' };
  const hotel = (id?: string) => (id?.startsWith(LOC) ? id.slice(LOC.length) : undefined);
  const { adults, children, infants } = i.pax;
  const leg = (rateId: string, back: boolean): TransferLeg | null => {
    const r = d.rates.find((x) => x.id === rateId);
    if (!r) return null;
    const shared = isShared(r);
    const adultSell = shared ? pos(r.adult) : undefined;
    const childSell = shared ? pos(r.child) || pos(r.adult) : undefined;
    const sell = shared ? adultSell! * adults + childSell! * children : pos(r.unit);
    return {
      rateId, transferType: shared ? 'Sharing Transfer' : 'Private Transfer', back,
      date: back ? i.returnDate ?? i.date : i.date, time: back ? i.returnTime : i.time,
      pickupArea: (back ? to : from).id, dropArea: (back ? from : to).id, pickupLocation: hotel(back ? i.toId : i.fromId),
      vehicleId: shared ? undefined : r.vehicles[0]?.id, adults, children, infants,
      sell: Math.round(sell * 100) / 100, unitSell: shared ? undefined : pos(r.unit), adultSell, childSell,
      cost: Math.round((shared ? pos(r.ca) * adults + (pos(r.cc) || pos(r.ca)) * children : pos(r.cu)) * 100) / 100,
    };
  };
  const ids = i.refId.split('~');
  const legs = ids.map((id, n) => leg(id, n === 1));
  if (legs.some((l) => !l)) return { error: 'This car is not available any more.' };
  return { legs: legs as TransferLeg[], total: priced.price.amount };
}

// ---------- Popular routes (SEO pages): airport to area, cheapest private car ----------

const slug = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function liveTransferRoutes(d: Data, limit = 60): TransferRoute[] {
  const today = new Date().toISOString().slice(0, 10);
  const best = new Map<string, TransferRoute>();
  for (const r of d.rates) {
    if (!isPrivate(r) || isReturn(r) || !svcIs(r, 'airport') || !validOn(r, today) || !(r.unit > 0)) continue;
    for (const f of r.from) {
      const a = d.areas[f];
      if (!a || a.type !== 'airport') continue;
      for (const t of r.to) {
        const b = d.areas[t];
        if (!b || b.type === 'airport') continue;
        const s = `${slug(a.name)}-to-${slug(b.name)}`;
        const cur = best.get(s);
        if (!cur || r.unit < cur.fromPrice.amount)
          best.set(s, { slug: s, mode: 'airport', from: a, to: b, durationMin: 0, fromPrice: { amount: r.unit, currency: CUR } });
      }
    }
  }
  return [...best.values()]
    .sort((x, y) => Number(y.from.city === y.to.city) - Number(x.from.city === x.to.city) || x.fromPrice.amount - y.fromPrice.amount)
    .slice(0, limit);
}
