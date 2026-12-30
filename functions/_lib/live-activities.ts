// Real activities from Bubble (test or live), turned into the shapes the pages use.
// Bubble returns simple flat data (ov_activities_list, ov_activity_detail, ov_activity_transfers); everything else
// (destinations, categories, options, quotes) is worked out here so Bubble runs as little as possible.
// Prices are B2C AED selling prices already worked out in Bubble (cost + 27%, never below Min Selling), VAT included.
//
// How ClickUrTrip sells activities (and so this site):
// - An Activity Rate is the ticket only, priced per person, one rate per Activity Option.
// - Transfers are separate Transfer Rates linked to the rate ("Tour Transfer Rates"): Sharing (SIC, per person)
//   and Private (PVT, per car, with the cars it can use). Only linked transfers are offered, for the guest's pickup area.
// - Tours (Tour Type "Tour") are always sold with a transfer; other types can also be booked as ticket only.
import type {
  ActivityCard, ActivityDetail, ActivityOption, ActivityQuote, CarPrice, CartItem, CountryCode, Destination, GetThere, ModePrices, PickupArea, PricedItem, SicPrice,
} from '../../shared/types';
import { callBubble } from './bubble';
import { cached } from './cache';
import type { Env } from './env';
import { snapshot, SNAPSHOT_AGE } from './snapshot';

import { DESTINATIONS } from './mock-data';

type RawRate = {
  id: string; optionId: string; option: string; transfer: string; adult: number; child: number; was: number; private: boolean;
  inclusions: string[]; exclusions: string[]; slots: string[]; cancelDays: number; cancelPolicy: string;
  validFrom: string; validTo: string; minPax: number; maxPax: number; note: string; bookBefore?: number;
  transferRates?: string[]; vehicles?: string[]; sicPickup?: string[]; sicReturn?: string[];
};
type RawActivity = {
  id: string; slug: string; name: string; city: string; countryCode: string; image: string; duration: string; from: number; was: number; tourType: string;
  sicFrom?: number; pvtFrom?: number;
  /** First photo of the activities inside a combo (used when the combo has no photo of its own). */
  comboImage?: string;
  description?: string; gallery?: string[]; childAge?: number; infantAge?: number; childAllowed?: boolean; infantAllowed?: boolean;
  minPax?: number; maxPax?: number; slot?: boolean; operationalFrom?: string; operationalTill?: string; faqs?: { q: string; a: string }[];
  areaId?: string; cityId?: string; vehiclesAllowed?: string[]; rates?: RawRate[];
  sicPickup?: string[]; sicReturn?: string[];
  /** Opening hours by date range (ClickUrTrip "Operations Details"). */
  periods?: { from: string; till: string; start: string; end: string; deleted?: boolean }[];
};
type RawVehicle = { id: string; name: string; pax: number; paxBags: number; bags: number };
type RawTransfer = {
  id: string; type: string; pickup: string[]; validFrom: string; validTill: string; active: boolean;
  adult: number; child: number; unit: number; maxHr: number; sicMin: number; sicMax: number; vehicles: RawVehicle[];
  /** Trip type code: RT (round trip), OW (one way)… Linked tour transfers have none (treated as round trip). */
  trip?: string;
  /** Set when a one-way rate is used for both ways (price already ×2). */
  legs?: number;
};
type RawTransfers = { rates: { rateId: string; transfers: RawTransfer[] }[]; areas: PickupArea[]; searched: RawTransfer[]; searchedAreas: PickupArea[] };

const CUR = 'AED';
const aed = (amount: number) => ({ amount: Math.round(amount * 100) / 100, currency: CUR });
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Clean page address: lowercase letters, digits and single dashes ("Auh City Tour + Grand Mosque" → "auh-city-tour-grand-mosque"). */
export const cleanSlug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** Tidies product names for display and search results: known short forms in capitals, single spaces. */
export const prettyName = (s: string) =>
  s.replace(/\s+/g, ' ').trim()
    .replace(/\b(auh|bbq|dxb|dwc|vip|uae|atv|utv|suv|ufc)\b/gi, (m) => m.toUpperCase())
    .replace(/\(([a-z])/g, (_, c: string) => `(${c.toUpperCase()})`)
    .replace(/\/([a-z])/g, (_, c: string) => `/${c.toUpperCase()}`);
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
const img = (u?: string) => (!u ? '' : u.startsWith('//') ? `https:${u}` : u);
const country = (c: string): CountryCode => (c?.toUpperCase().startsWith('KE') ? 'KE' : 'AE');
const COUNTRY_NAME: Record<CountryCode, string> = { AE: 'United Arab Emirates', KE: 'Kenya' };
const clean = (list: string[] = []) => list.map((s) => s.trim().replace(/^[*•-]\s*/, '').replace(/\.$/, '')).filter(Boolean);
const isVat = (s: string) => /^vat$/i.test(s.trim().replace(/\.$/, ''));
/**
 * How each ClickUrTrip Tour Type can be sold:
 * - "Tour", "Tour Combo": only with a transfer (shared or private). No transfer set up = not sold online.
 * - "Ticket Combo": ticket only (transfers are bought separately).
 * - Everything else (Attraction, "Ticket + Tour"…): ticket only, shared or private.
 */
type SellKind = 'tour' | 'ticket' | 'any';
const sellKind = (tourType: string): SellKind => (/^tour\b/i.test(tourType.trim()) ? 'tour' : /ticket\s*combo/i.test(tourType) ? 'ticket' : 'any');
const isCombo = (tourType: string) => /combo/i.test(tourType);
const isSic = (t: RawTransfer) => /shar/i.test(t.type);
/**
 * Transfers to use, by your rule: round-trip rates first. Attractions (not tours) without a round-trip rate from a
 * pickup area use that area's one-way rate for both ways (price ×2, legs = 2). Other trip types are left out.
 */
function effectiveTransfers(list: RawTransfer[], tourType: string): RawTransfer[] {
  const trip = (t: RawTransfer) => (t.trip || 'RT').toUpperCase();
  const rt = list.filter((t) => trip(t) === 'RT');
  if (sellKind(tourType) === 'tour') return rt;
  const covered = (t: RawTransfer, area: string) => rt.some((r) => isSic(r) === isSic(t) && r.pickup.includes(area));
  const ow = list
    .filter((t) => trip(t) === 'OW')
    .map((t) => ({ ...t, pickup: t.pickup.filter((ar) => !covered(t, ar)), adult: t.adult * 2, child: t.child * 2, unit: t.unit * 2, legs: 2 }))
    .filter((t) => t.pickup.length);
  return [...rt, ...ow];
}
const isPvt = (t: RawTransfer) => /priv/i.test(t.type);

/** Category from the activity name (ClickUrTrip has no B2C category field yet). */
function categoryOf(name: string, tourType: string, c: CountryCode): { slug: string; name: string } {
  const n = `${name} ${tourType}`.toLowerCase();
  if (/desert|dune|safari camp/.test(n) && c === 'AE') return { slug: 'desert-safari', name: 'Desert safaris' };
  if (/cruise|dhow|yacht|boat/.test(n)) return { slug: 'cruises', name: 'Cruises' };
  if (/world|aquaventure|water ?park|theme|legoland|wild wadi|motiongate/.test(n)) return { slug: 'theme-parks', name: 'Theme and water parks' };
  if (/city tour|sightseeing/.test(n)) return { slug: 'city-tours', name: 'City tours' };
  if (c === 'KE' && /safari|game|park|mara/.test(n)) return { slug: 'wildlife', name: 'Wildlife safaris' };
  return { slug: 'attractions', name: 'Attractions and tickets' };
}

/** "From" prices per way of getting there, from the activity's stored OV prices. */
function modesOf(a: RawActivity): ModePrices {
  const m: ModePrices = {};
  const kind = sellKind(a.tourType);
  if (kind !== 'tour') m.direct = aed(a.from);
  if (kind === 'ticket') return m;
  if (a.sicFrom) m.sic = aed(a.from + a.sicFrom);
  if (a.pvtFrom) {
    m.pvt = aed(a.from + a.pvtFrom / 2);
    m.pvtCar = aed(a.pvtFrom);
  }
  return m;
}

function card(a: RawActivity): ActivityCard {
  const c = country(a.countryCode);
  const cat = categoryOf(a.name, a.tourType, c);
  const rates = a.rates ?? [];
  const modes = modesOf(a);
  const lowest = [modes.direct, modes.sic, modes.pvt].filter(Boolean).sort((x, y) => x!.amount - y!.amount)[0] ?? aed(a.from);
  return {
    id: a.id,
    slug: cleanSlug(a.slug || a.name),
    citySlug: slugify(a.city || 'dubai'),
    cityName: a.city || 'Dubai',
    country: c,
    name: prettyName(a.name),
    image: img(a.image) || img(a.comboImage),
    category: cat.name,
    categorySlug: cat.slug,
    duration: a.duration || '',
    fromPrice: lowest,
    wasPrice: a.was > a.from && modes.direct ? aed(a.was) : undefined,
    instant: true,
    freeCancellation: rates.length ? rates.some((r) => /^refund/i.test(r.cancelPolicy)) : false,
    hotelPickup: !!(modes.sic || modes.pvt),
    badge: isCombo(a.tourType) ? 'Combo' : undefined,
    modes,
  };
}

/**
 * Transfers offered with a rate: the ones linked to it (tours, "Tour Transfer Rates"); if none are linked,
 * the ones found by location like ClickUrTrip's own quotes: pickup area -> the activity's area, same service type, round trip.
 */
function transfersFor(t: RawTransfers, rate: RawRate): RawTransfer[] {
  const linkedIds = new Set(rate.transferRates ?? []);
  if (linkedIds.size) return (t.rates.find((x) => x.rateId === rate.id)?.transfers ?? []).filter((x) => linkedIds.has(x.id));
  return t.searched;
}

// ---------- Bubble calls (cached at the edge, purged by /api/cache_purge) ----------

export const rawActivities = (env: Env) =>
  cached('bubble_activities', { v: 2 }, () => snapshot(env, 'ov_activities_list:v1', SNAPSHOT_AGE.prices, async () => {
    const r = await callBubble<{ activities?: RawActivity[] }>(env, 'ov_activities_list', {});
    // No current rate = no price: keep it off the site (Bubble's refresh sets 0 when nothing is valid).
    const priced = (r?.activities ?? []).filter((a) => a?.id && a.name && Number(a.from) > 0);
    // Tours (incl. Tour Combos) sell with a transfer only. Bubble's "from" transfer prices only look at transfers linked
    // to the rate; when there are none, work them out from the transfer search (round trip, same area and service type).
    await Promise.all(priced.filter((a) => sellKind(a.tourType) === 'tour' && !(Number(a.sicFrom) > 0) && !(Number(a.pvtFrom) > 0)).map(async (a) => {
      // One slow tour must not hold up the whole list (it just stays off the list until the next load).
      try {
        await tourFrom(a);
      } catch {
        /* skip */
      }
    }));
    return priced.filter((a) => sellKind(a.tourType) !== 'tour' || Number(a.sicFrom) > 0 || Number(a.pvtFrom) > 0);
    async function tourFrom(a: RawActivity) {
      const day = today(country(a.countryCode));
      // Straight to ClickUrTrip (no per-tour cache reads/writes): keeps a cold list load under the subrequest limit.
      const list = effectiveTransfers((await fetchTransfers(env, a.id, (await fetchDetail(env, a.id))?.areaId)).searched, a.tourType).filter((t) => t.active && (!t.validTill || dayOf(t.validTill) >= day));
      const sic = list.filter(isSic).map((t) => t.adult).filter((n) => n > 0);
      const pvt = list.filter((t) => !isSic(t)).map((t) => t.unit).filter((n) => n > 0);
      if (sic.length) a.sicFrom = Math.min(...sic);
      if (pvt.length) a.pvtFrom = Math.min(...pvt);
    }
  }));

const rawDetail = (env: Env, id: string) => cached('bubble_activity', { id, v: 2 }, () => snapshot(env, `ov_activity_detail:v1:${id}`, SNAPSHOT_AGE.prices, () => fetchDetail(env, id)));
async function fetchDetail(env: Env, id: string) {
  const r = await callBubble<{ activities?: RawActivity[] }>(env, 'ov_activity_detail', { activity: id });
  const a = r?.activities?.[0] ?? null;
  // Time slots only for products marked "Slot" in ClickUrTrip; rates of other products may still carry old slot lists.
  if (a && a.slot === false) a.rates = (a.rates ?? []).map((x) => ({ ...x, slots: [] }));
  // Expired rates are dropped here (ClickUrTrip's new workflow engine hangs on a "now" filter inside the detail list).
  const todayDxb = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
  if (a) a.rates = (a.rates ?? []).filter((x) => !x.validTo || dayOf(x.validTo) >= todayDxb);
  return a;
}

/**
 * Transfers of an activity. The "searched" ones (not linked to a rate) match by the activity's Area; with no Area set,
 * Bubble would ignore that filter and return transfers for anywhere, so they are dropped.
 */
const rawTransfers = (env: Env, id: string, areaId: string | undefined) =>
  cached('bubble_activity_transfers', { id, v: 2 }, () => snapshot(env, `ov_activity_transfers:v1:${id}`, SNAPSHOT_AGE.prices, () => fetchTransfers(env, id, areaId)));
async function fetchTransfers(env: Env, id: string, areaId: string | undefined): Promise<RawTransfers> {
  const r = await callBubble<RawTransfers>(env, 'ov_activity_transfers', { activity: id });
  const searchOk = !!areaId;
  return { rates: r?.rates ?? [], areas: r?.areas ?? [], searched: searchOk ? r?.searched ?? [] : [], searchedAreas: searchOk ? r?.searchedAreas ?? [] : [] };
}

export async function liveActivities(env: Env, p: { city?: string; category?: string; country?: string }): Promise<ActivityCard[]> {
  return (await rawActivities(env)).map(card).filter(
    (a) => (!p.city || a.citySlug === p.city) && (!p.category || a.categorySlug === p.category) && (!p.country || a.country === p.country),
  );
}

/** Cities that have at least one online activity; photo and tagline from the site's own city list when we have one. */
export async function liveDestinations(env: Env): Promise<Destination[]> {
  const cards = await liveActivities(env, {});
  const bySlug = new Map<string, ActivityCard[]>();
  for (const c of cards) bySlug.set(c.citySlug, [...(bySlug.get(c.citySlug) ?? []), c]);
  return [...bySlug.entries()]
    .map(([slug, list]) => {
      const known = DESTINATIONS.find((d) => d.slug === slug);
      return {
        slug,
        name: list[0].cityName,
        country: list[0].country,
        countryName: COUNTRY_NAME[list[0].country],
        heroImage: known?.heroImage || list[0].image,
        tagline: known?.tagline,
        activityCount: list.length,
        fromPrice: aed(Math.min(...list.map((a) => a.fromPrice.amount))),
      };
    })
    .sort((a, b) => b.activityCount - a.activityCount);
}

export async function liveActivity(env: Env, slug: string): Promise<ActivityDetail | null> {
  const list = await rawActivities(env);
  const want = cleanSlug(slug);
  const hit = list.find((a) => cleanSlug(a.slug || a.name) === want);
  if (!hit) return null;
  const a = await rawDetail(env, hit.id);
  if (!a?.id) return null;
  const base = card({ ...a, slug: hit.slug || slugify(hit.name), sicFrom: hit.sicFrom, pvtFrom: hit.pvtFrom });
  const rates = (a.rates ?? []).filter((r) => r.adult > 0);
  const transfers: RawTransfers = base.modes?.sic || base.modes?.pvt ? await rawTransfers(env, a.id, a.areaId) : { rates: [], areas: [], searched: [], searchedAreas: [] };

  // One option per ClickUrTrip "Activity Option" (the ticket); the way of getting there is chosen separately.
  const groups = new Map<string, RawRate[]>();
  for (const r of rates) {
    const key = r.optionId || r.id;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const todayIso = today(country(a.countryCode));
  const allowedCars = new Set(a.vehiclesAllowed ?? []);
  const seatsOf = (v: RawVehicle) => v.pax || v.paxBags;
  /** Current linked transfers of a rate, as per-area price tables (the quote re-checks the date). */
  const tablesFor = (rate: RawRate) => {
    const list = effectiveTransfers(transfersFor(transfers, rate), a.tourType).filter((t) => t.active && (!t.validTill || dayOf(t.validTill) >= todayIso));
    const sic: Record<string, SicPrice> = {};
    const pvt: Record<string, CarPrice[]> = {};
    for (const t of list) {
      if (isSic(t) && t.adult > 0)
        for (const ar of t.pickup) if (!sic[ar] || t.adult < sic[ar].adult) sic[ar] = { adult: t.adult, child: t.child || t.adult, minPax: t.sicMin || undefined, maxPax: t.sicMax || undefined };
      if (isPvt(t) && t.unit > 0) {
        const cars = t.vehicles.filter((v) => (!allowedCars.size || allowedCars.has(v.id)) && seatsOf(v) > 0);
        for (const ar of t.pickup)
          for (const v of cars) {
            const row = (pvt[ar] ??= []);
            const same = row.find((c) => c.name === v.name);
            if (!same) row.push({ unit: t.unit, seats: seatsOf(v), name: v.name });
            else if (t.unit < same.unit) same.unit = t.unit;
          }
      }
    }
    for (const ar of Object.keys(pvt)) pvt[ar].sort((x, y) => x.seats - y.seats || x.unit - y.unit);
    return { sic, pvt };
  };

  const options: ActivityOption[] = [...groups.entries()].map(([id, rs]) => {
    const cheapest = rs.reduce((m, r) => (r.adult < m.adult ? r : m), rs[0]);
    const kind = sellKind(a.tourType);
    const { sic, pvt } = kind === 'ticket' ? { sic: {}, pvt: {} } : tablesFor(cheapest);
    const modes: GetThere[] = [];
    if (kind !== 'tour') modes.push('direct');
    if (Object.keys(sic).length) modes.push('sic');
    if (Object.keys(pvt).length) modes.push('pvt');
    return {
      id,
      name: cheapest.option || base.name,
      features: clean(cheapest.inclusions).filter((s) => !isVat(s)).slice(0, 4),
      adult: aed(cheapest.adult),
      child: aed(cheapest.child || cheapest.adult),
      wasAdult: cheapest.was > cheapest.adult ? aed(cheapest.was) : undefined,
      transfers: [],
      timed: rs.some((r) => r.slots?.length),
      modes,
      sicByArea: Object.keys(sic).length ? sic : undefined,
      pvtByArea: Object.keys(pvt).length ? pvt : undefined,
      minPax: Math.max(1, cheapest.minPax || 0, a.minPax || 0),
    };
  }).sort((x, y) => x.adult.amount - y.adult.amount);
  const usesSearch = rates.some((r) => !(r.transferRates ?? []).length);
  const seen = new Set<string>();
  const pickupAreas = [...transfers.areas, ...(usesSearch ? transfers.searchedAreas : [])]
    .filter((x) => x.id && x.name && !seen.has(x.id) && !!seen.add(x.id))
    .sort((x, y) => x.name.localeCompare(y.name));
  const defaultAreaId = (pickupAreas.find((x) => /^bur dubai$/i.test(x.name)) ?? pickupAreas.find((x) => /^deira$/i.test(x.name))
    ?? pickupAreas.find((x) => /bur dubai|deira/i.test(x.name)) ?? pickupAreas[0])?.id;

  const sellable = options.filter((o) => o.modes?.length);
  if (!sellable.length) { console.warn('activity not sellable (no pickup areas / Area empty?)', a.id, a.name); return null; } // e.g. a tour with no transfer set up for any pickup area
  options.splice(0, options.length, ...sellable);
  const first = rates[0];
  const refundable = rates.some((r) => /^refund/i.test(r.cancelPolicy));
  const cancelHours = Math.max(1, ...rates.filter((r) => /^refund/i.test(r.cancelPolicy)).map((r) => r.cancelDays || 1)) * 24;
  const allSlots = [...new Set(rates.flatMap((r) => r.slots ?? []))].sort();
  const related = (await liveActivities(env, { city: base.citySlug })).filter((x) => x.id !== base.id).slice(0, 4);

  return {
    ...base,
    gallery: (a.gallery ?? []).map(img).filter(Boolean),
    description: a.description || '',
    highlights: clean(first?.inclusions).filter((s) => !isVat(s)).slice(0, 5),
    inclusions: clean(first?.inclusions),
    exclusions: clean(first?.exclusions),
    knowBefore: [...new Set(rates.map((r) => r.note?.trim()).filter(Boolean))].concat('Prices include VAT.'),
    cancellation: refundable
      ? `Free cancellation up to ${cancelHours} hours before the start time (local time).${rates.some((r) => !/^refund/i.test(r.cancelPolicy)) ? ' Some options are non-refundable: the price box shows it for the option you pick.' : ''}`
      : 'Non-refundable once booked. Date changes depend on availability.',
    timing: allSlots.length ? `${allSlots[0]} to ${allSlots[allSlots.length - 1]}` : undefined,
    options,
    ages: {
      childFrom: (a.infantAge ?? 0) + 1 || 3,
      childTo: a.childAge || 11,
      infantTo: a.infantAge || 2,
      childAllowed: a.childAllowed !== false,
      infantAllowed: a.infantAllowed !== false,
    },
    closedWeekdays: [],
    minPax: Math.max(1, a.minPax || 1),
    maxPax: a.maxPax || undefined,
    faqs: (a.faqs ?? []).filter((f) => f.q && f.a),
    related,
    freeCancellation: refundable,
    pickupAreas,
    defaultAreaId,
  };
}

// ---------- Live quote (same rules Bubble applies again when the booking is made) ----------

/** Bubble saves dates at midnight India time (staff are in India): read them as calendar dates in that time. */
const dayOf = (iso?: string) => (iso ? new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10) : '');
const today = (c: CountryCode) => new Date(Date.now() + (c === 'KE' ? 3 : 4) * 3600_000).toISOString().slice(0, 10);
const validOn = (from: string, till: string, date: string) => (!from || dayOf(from) <= date) && (!till || dayOf(till) >= date);

export const toMode = (id?: string): GetThere => (id === 'sic' || id === 'shared' ? 'sic' : id === 'pvt' || id === 'private' ? 'pvt' : 'direct');
export const MODE_LABEL: Record<GetThere, string> = { direct: 'Ticket only', sic: 'Shared transfer', pvt: 'Private transfer' };

type QuoteIn = { activityId: string; optionId: string; transferId: string; areaId?: string; date: string; adults: number; children: number; infants: number };

/** What ClickUrTrip needs to book a quoted line (server only, never sent to the browser). */
export type BookLine = {
  activityId: string; rateId: string; transferType: 'Ticket Only' | 'Sharing Transfer' | 'Private Transfer';
  transferRateId?: string; vehicleId?: string; cars?: number; areaId?: string;
  /** 2 when a one-way transfer rate is used for both ways. */
  legs?: number;
  adults: number; children: number; infants: number;
  /** Website price per person, transfer included (AED, VAT included). */
  adultSell: number; childSell: number;
};

export async function liveActivityQuote(env: Env, p: QuoteIn): Promise<ActivityQuote | null> {
  return (await quoteWithBook(env, p))?.q ?? null;
}

export async function quoteWithBook(env: Env, p: QuoteIn): Promise<{ q: ActivityQuote; book?: BookLine } | null> {
  const list = await rawActivities(env);
  const hit = list.find((a) => a.id === p.activityId);
  if (!hit) return null;
  const a = await rawDetail(env, hit.id);
  if (!a) return null;
  const c = country(a.countryCode);
  const modes = modesOf({ ...a, sicFrom: hit.sicFrom, pvtFrom: hit.pvtFrom });
  const mode = toMode(p.transferId);
  const date = p.date || today(c);
  const base: ActivityQuote = { activityId: a.id, optionId: p.optionId, transferId: mode, date, available: true, slots: [], currency: CUR, lines: [], total: 0, country: c };
  const no = (note: string) => ({ q: { ...base, available: false, note } as ActivityQuote });

  if (!modes[mode]) return no(mode === 'direct' ? 'This tour includes a transfer. Please choose shared or private.' : `${MODE_LABEL[mode]} is not offered for this experience.`);
  const rates = (a.rates ?? []).filter((r) => r.adult > 0 && (r.optionId || r.id) === p.optionId);
  const rate = rates.filter((r) => validOn(r.validFrom, r.validTo, date)).sort((x, y) => x.adult - y.adult)[0];
  if (date <= today(c)) return no('Please choose a date from tomorrow.');
  if (rate?.bookBefore && rate.bookBefore > 1) {
    const earliest = new Date(Date.parse(`${today(c)}T00:00:00Z`) + rate.bookBefore * 86400_000).toISOString().slice(0, 10);
    if (date < earliest) return no(`Please book at least ${rate.bookBefore} days ahead for this option.`);
  }
  if (a.operationalTill && dayOf(a.operationalTill) < date) return no('Not running on this date. Please pick an earlier date.');
  if (!rate) return no(rates.length ? 'Not available on this date. Please pick another day.' : 'This option is not available any more.');
  const adults = Math.max(0, p.adults);
  const children = a.childAllowed === false ? 0 : Math.max(0, p.children);
  const pax = adults + children;
  if (adults < 1) return no('At least one adult is needed.');
  const minPax = Math.max(1, rate.minPax || 0, a.minPax || 0);
  if (pax < minPax) return no(`This option needs at least ${minPax} guests.`);
  const maxPax = rate.maxPax || a.maxPax || 0;
  if (maxPax && pax > maxPax) return no(`This option takes at most ${maxPax} guests per booking. Chat with us for group bookings.`);

  const childTicket = rate.child || rate.adult;
  const book: BookLine = {
    activityId: a.id, rateId: rate.id, transferType: 'Ticket Only', areaId: mode === 'direct' ? undefined : p.areaId,
    adults, children, infants: Math.max(0, p.infants || 0), adultSell: rate.adult, childSell: childTicket,
  };
  const lines = [{ label: `Ticket · adult × ${adults}`, amount: r2(rate.adult * adults) }];
  if (children) lines.push({ label: `Ticket · child × ${children}`, amount: r2((rate.child || rate.adult) * children) });
  let was = rate.was > rate.adult ? r2(rate.was * adults + (rate.child || rate.adult) * children) : 0;
  let vehicle: string | undefined;

  if (mode !== 'direct') {
    if (!p.areaId) return no('Choose your pickup area to see the price.');
    const usable = effectiveTransfers(transfersFor(await rawTransfers(env, a.id, a.areaId), rate), a.tourType).filter((t) => t.active && t.pickup.includes(p.areaId!) && validOn(t.validFrom, t.validTill, date));
    if (mode === 'sic') {
      const sic = usable.filter((t) => isSic(t) && t.adult > 0 && (!t.sicMax || pax <= t.sicMax)).sort((x, y) => x.adult - y.adult)[0];
      if (!sic) return no('Shared pickup is not available from this area on this date. Try a private transfer or chat with us.');
      const sicMin = Math.max(2, sic.sicMin || 0);
      if (pax < sicMin) return no(`Shared pickup needs at least ${sicMin} guests. For fewer guests choose a private transfer.`);
      const add = r2(sic.adult * adults + (sic.child || sic.adult) * children);
      Object.assign(book, { transferType: 'Sharing Transfer', transferRateId: sic.id, legs: sic.legs ?? 1, adultSell: r2(rate.adult + sic.adult), childSell: r2(childTicket + (sic.child || sic.adult)) });
      lines.push({ label: `Shared pickup × ${pax} guest${pax > 1 ? 's' : ''}`, amount: add });
      if (was) was = r2(was + add);
    } else {
      const allowed = new Set(a.vehiclesAllowed ?? []);
      let best: { price: number; cars: number; name: string; seats: number; vehicleId: string; rateId: string; legs: number } | null = null;
      for (const t of usable.filter((x) => isPvt(x) && x.unit > 0)) {
        const cars = t.vehicles.filter((v) => (!allowed.size || allowed.has(v.id)) && (v.pax || v.paxBags) > 0);
        if (!cars.length) continue;
        const seats = (v: RawVehicle) => v.pax || v.paxBags;
        const fits = cars.filter((v) => seats(v) >= pax);
        const choices = fits.length ? fits.map((v) => ({ v, n: 1 })) : [cars.sort((x, y) => seats(y) - seats(x))[0]].map((v) => ({ v, n: Math.ceil(pax / seats(v)) }));
        for (const { v, n } of choices) {
          const price = r2(t.unit * n);
          if (!best || price < best.price || (price === best.price && seats(v) < best.seats)) best = { price, cars: n, name: v.name, seats: seats(v), vehicleId: v.id, rateId: t.id, legs: t.legs ?? 1 };
        }
      }
      if (!best) return no('Private transfer is not available from this area on this date. Chat with us and we will arrange it.');
      vehicle = best.name;
      const share = best.price / pax;
      Object.assign(book, { transferType: 'Private Transfer', transferRateId: best.rateId, legs: best.legs, vehicleId: best.vehicleId, cars: best.cars, adultSell: r2(rate.adult + share), childSell: r2(childTicket + share) });
      lines.push({ label: `Private ${best.name}${best.cars > 1 ? ` × ${best.cars}` : ''}`, amount: best.price });
      if (was) was = r2(was + best.price);
    }
  }

  const total = r2(lines.reduce((s, l) => s + l.amount, 0));
  const slots = (rate.slots ?? []).map((time) => ({ time }));
  const t = timesFor(a, rate, mode, date);
  const refundable = /^refund/i.test(rate.cancelPolicy);
  const hours = Math.max(1, rate.cancelDays || 1) * 24;
  const offset = c === 'KE' ? '+03:00' : '+04:00';
  const start = slots[0]?.time ?? '09:00';
  const q: ActivityQuote = {
    ...base,
    slots,
    lines,
    total,
    wasTotal: was > total ? was : undefined,
    vehicle,
    ...t,
    freeCancelUntil: refundable ? new Date(Date.parse(`${date}T${start}:00${offset}`) - hours * 3600_000).toISOString() : undefined,
    freeCancelHours: refundable ? hours : undefined,
  };
  return { q, book };
}

const HHMM = /^\d{2}:\d{2}$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const times = (l?: string[]) => [...new Set((l ?? []).filter((x) => HHMM.test(x)))].sort();

/**
 * Times for an option on a date (your rules):
 * - Opening hours come from the activity's Operations Details valid on that date.
 * - Shared transfer: pickup / return times from the rate, or the activity's default list when the rate has none.
 * - Private transfer: pickup from opening until 2 h before closing (1 h drive + 1 h visit), every 30 min.
 *   With a time slot, the pickup must be at least 1 h before the slot (checked when booking).
 */
function timesFor(a: RawActivity, rate: RawRate, mode: GetThere, date: string): Pick<ActivityQuote, 'pickupTimes' | 'returnTimes' | 'hours'> {
  const p = (a.periods ?? []).find((x) => !x.deleted && HHMM.test(x.start) && HHMM.test(x.end) && validOn(x.from, x.till, date));
  const hours = p ? { open: p.start, close: p.end } : undefined;
  if (mode === 'sic') {
    const pick = times(rate.sicPickup).length ? times(rate.sicPickup) : times(a.sicPickup);
    const back = times(rate.sicReturn).length ? times(rate.sicReturn) : times(a.sicReturn);
    return { hours, pickupTimes: pick.length ? pick : undefined, returnTimes: back.length ? back : undefined };
  }
  if (mode === 'pvt') {
    const open = hours && hours.open !== '00:00' ? toMin(hours.open) : 8 * 60;
    let close = hours && hours.close !== '00:00' ? toMin(hours.close) : 20 * 60;
    if (close <= open) close += 24 * 60;
    const last = Math.max(open, Math.min(close - 120, 23 * 60 + 30));
    const out: string[] = [];
    for (let m = open; m <= last; m += 30) out.push(toHHMM(m));
    return { hours, pickupTimes: out };
  }
  return { hours };
}

/** Checks the guest's times against the quote. Returns a message, or null when fine. */
export function checkTimes(q: ActivityQuote, i: { time?: string; pickupTime?: string; returnTime?: string }): string | null {
  if (q.slots.length && !i.time) return 'Please pick a time.';
  if (q.slots.length && i.time && !q.slots.some((s) => s.time === i.time)) return `${i.time} is not available any more. Please pick another time.`;
  if (q.pickupTimes?.length) {
    if (!i.pickupTime || !q.pickupTimes.includes(i.pickupTime)) return 'Please pick a pickup time.';
    if (q.transferId === 'pvt' && i.time && toMin(i.pickupTime) > toMin(i.time) - 60) return 'The pickup must be at least 1 hour before your entry time.';
  }
  if (q.returnTimes?.length && (!i.returnTime || !q.returnTimes.includes(i.returnTime))) return 'Please pick a return time.';
  return null;
}

/** Start, end and slot to save on the ClickUrTrip line (local clock readings; null when ClickUrTrip works them out). */
export function serviceTimes(q: ActivityQuote, i: { time?: string; pickupTime?: string; returnTime?: string }) {
  const slot = i.time && q.slots.some((s) => s.time === i.time) ? i.time : undefined;
  const start = i.pickupTime || slot || (q.transferId === 'direct' ? q.hours?.open : undefined);
  const end = q.transferId === 'sic' ? i.returnTime : q.transferId === 'direct' && !slot ? q.hours?.close : undefined;
  return { slot, start, end: end && start && toMin(end) > toMin(start) ? end : undefined };
}

/** Prices one activity cart line with the live quote (used by cart_price and booking_create while those run on the site). */
export async function livePriceActivity(env: Env, i: CartItem): Promise<PricedItem> {
  const needs: PricedItem['needs'] = [];
  const q = await liveActivityQuote(env, { activityId: i.refId, optionId: i.optionId ?? '', transferId: i.transferId ?? 'direct', areaId: i.areaId, date: i.date, ...i.pax });
  if (!q) return { key: i.key, error: 'This tour is no longer available.', needs };
  if (!q.available) return { key: i.key, error: q.note ?? 'Not available on this date.', needs };
  const bad = checkTimes(q, i);
  if (bad) return { key: i.key, error: bad, needs };
  if (q.transferId !== 'direct') needs.push('pickup');
  return { key: i.key, price: { amount: q.total, currency: q.currency }, needs };
}

export const liveCountryOf = async (env: Env, activityId: string): Promise<CountryCode | undefined> => {
  const a = (await rawActivities(env)).find((x) => x.id === activityId);
  return a ? country(a.countryCode) : undefined;
};
