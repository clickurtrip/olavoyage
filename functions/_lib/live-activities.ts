// Real activities from Bubble (test or live), turned into the shapes the pages use.
// Bubble returns simple flat data (ov_activities_list, ov_activity_detail); everything else
// (destinations, categories, options, quotes) is worked out here so Bubble runs as little as possible.
// Prices are B2C AED selling prices already worked out in Bubble (cost + 27%, never below Min Selling), VAT included.
import type {
  ActivityCard, ActivityDetail, ActivityOption, ActivityQuote, CountryCode, Destination, PricedItem, CartItem, TransferChoice,
} from '../../shared/types';
import { callBubble } from './bubble';
import { cached } from './cache';
import type { Env } from './env';
import { DESTINATIONS } from './mock-data';

type RawRate = {
  id: string; optionId: string; option: string; transfer: string; adult: number; child: number; was: number; private: boolean;
  inclusions: string[]; exclusions: string[]; slots: string[]; cancelDays: number; cancelPolicy: string;
  validFrom: string; validTo: string; minPax: number; maxPax: number; note: string;
};
type RawActivity = {
  id: string; slug: string; name: string; city: string; countryCode: string; image: string; duration: string; from: number; was: number; tourType: string;
  description?: string; gallery?: string[]; childAge?: number; infantAge?: number; childAllowed?: boolean; infantAllowed?: boolean;
  minPax?: number; maxPax?: number; slot?: boolean; operationalFrom?: string; operationalTill?: string; faqs?: { q: string; a: string }[]; rates?: RawRate[];
};

const CUR = 'AED';
const aed = (amount: number) => ({ amount: Math.round(amount * 100) / 100, currency: CUR });
const r2 = (n: number) => Math.round(n * 100) / 100;
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
const img = (u?: string) => (!u ? '' : u.startsWith('//') ? `https:${u}` : u);
const country = (c: string): CountryCode => (c?.toUpperCase().startsWith('KE') ? 'KE' : 'AE');
const COUNTRY_NAME: Record<CountryCode, string> = { AE: 'United Arab Emirates', KE: 'Kenya' };
const clean = (list: string[] = []) => list.map((s) => s.trim().replace(/\.$/, '')).filter(Boolean);
const isVat = (s: string) => /^vat$/i.test(s.trim().replace(/\.$/, ''));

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

const transferId = (label: string) => (/ticket/i.test(label) || !label ? 'none' : /shar/i.test(label) ? 'shared' : 'private');
const transferLabel = (id: string) => (id === 'none' ? 'Ticket only' : id === 'shared' ? 'Shared transfer' : 'Private car');

function card(a: RawActivity): ActivityCard {
  const c = country(a.countryCode);
  const cat = categoryOf(a.name, a.tourType, c);
  const rates = a.rates ?? [];
  return {
    id: a.id,
    slug: a.slug || slugify(a.name),
    citySlug: slugify(a.city || 'dubai'),
    cityName: a.city || 'Dubai',
    country: c,
    name: a.name,
    image: img(a.image),
    category: cat.name,
    categorySlug: cat.slug,
    duration: a.duration || '',
    fromPrice: aed(a.from),
    wasPrice: a.was > a.from ? aed(a.was) : undefined,
    instant: true,
    freeCancellation: rates.length ? rates.some((r) => /^refund/i.test(r.cancelPolicy)) : false,
    hotelPickup: rates.length ? rates.some((r) => transferId(r.transfer) !== 'none') : /transfer|pick/i.test(a.tourType),
  };
}

// ---------- Bubble calls (cached at the edge, purged by /api/cache_purge) ----------

export const rawActivities = (env: Env) =>
  cached('bubble_activities', {}, async () => {
    const r = await callBubble<{ activities?: RawActivity[] }>(env, 'ov_activities_list', {});
    return (r?.activities ?? []).filter((a) => a?.id && a.name);
  });

const rawDetail = (env: Env, id: string) =>
  cached('bubble_activity', { id }, async () => {
    const r = await callBubble<{ activities?: RawActivity[] }>(env, 'ov_activity_detail', { activity: id });
    return r?.activities?.[0] ?? null;
  });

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
  const hit = list.find((a) => (a.slug || slugify(a.name)) === slug);
  if (!hit) return null;
  const a = await rawDetail(env, hit.id);
  if (!a?.id) return null;
  const base = card({ ...a, slug: hit.slug || slugify(hit.name) });
  const rates = (a.rates ?? []).filter((r) => r.adult > 0);

  // One option per ClickUrTrip "Activity Option"; each rate of that option is one way to get there.
  const groups = new Map<string, RawRate[]>();
  for (const r of rates) {
    const key = r.optionId || r.id;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const options: ActivityOption[] = [...groups.entries()].map(([id, rs]) => {
    const cheapest = rs.reduce((m, r) => (r.adult < m.adult ? r : m), rs[0]);
    const onlyOne = new Set(rs.map((r) => transferId(r.transfer))).size === 1;
    const transfers: TransferChoice[] = rs
      .map((r) => {
        const tid = transferId(r.transfer);
        const label = onlyOne && tid !== 'none' ? `${transferLabel(tid)} included` : transferLabel(tid);
        return { id: tid, label, extra: aed(Math.max(0, r.adult - cheapest.adult)), per: 'person' as const };
      })
      .filter((t, i, all) => all.findIndex((x) => x.id === t.id) === i)
      .sort((x, y) => x.extra.amount - y.extra.amount);
    const features = clean(cheapest.inclusions).filter((s) => !isVat(s)).slice(0, 4);
    return {
      id,
      name: cheapest.option || base.name,
      features,
      adult: aed(cheapest.adult),
      child: aed(cheapest.child || cheapest.adult),
      wasAdult: cheapest.was > cheapest.adult ? aed(cheapest.was) : undefined,
      transfers,
      timed: rs.some((r) => r.slots?.length),
    };
  }).sort((x, y) => x.adult.amount - y.adult.amount);

  const first = rates.find((r) => groups.get(r.optionId || r.id)) ?? rates[0];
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
  };
}

// ---------- Live quote (same rules Bubble applies again when the booking is made) ----------

/** Bubble saves dates at midnight India time (staff are in India): read them as calendar dates in that time. */
const dayOf = (iso?: string) => (iso ? new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10) : '');
const today = (c: CountryCode) => new Date(Date.now() + (c === 'KE' ? 3 : 4) * 3600_000).toISOString().slice(0, 10);

export async function liveActivityQuote(env: Env, p: { activityId: string; optionId: string; transferId: string; date: string; adults: number; children: number; infants: number }): Promise<ActivityQuote | null> {
  const list = await rawActivities(env);
  const hit = list.find((a) => a.id === p.activityId);
  if (!hit) return null;
  const a = await rawDetail(env, hit.id);
  if (!a) return null;
  const c = country(a.countryCode);
  const rates = (a.rates ?? []).filter((r) => r.adult > 0 && (r.optionId || r.id) === p.optionId);
  const tid = p.transferId || 'none';
  const date = p.date || today(c);
  const base: ActivityQuote = { activityId: a.id, optionId: p.optionId, transferId: tid, date, available: true, slots: [], currency: CUR, lines: [], total: 0, country: c };
  const forDate = rates.filter((r) => (!r.validFrom || dayOf(r.validFrom) <= date) && (!r.validTo || dayOf(r.validTo) >= date));
  const rate = forDate.find((r) => transferId(r.transfer) === tid) ?? forDate.sort((x, y) => x.adult - y.adult)[0];
  if (date <= today(c)) return { ...base, available: false, note: 'Please choose a date from tomorrow.' };
  if (a.operationalTill && dayOf(a.operationalTill) < date) return { ...base, available: false, note: 'Not running on this date. Please pick an earlier date.' };
  if (!rate) return { ...base, available: false, note: rates.length ? 'Not available on this date. Please pick another day.' : 'This option is not available any more.' };
  const adults = Math.max(0, p.adults);
  const children = a.childAllowed === false ? 0 : Math.max(0, p.children);
  const pax = adults + children;
  if (adults < 1) return { ...base, available: false, note: 'At least one adult is needed.' };
  const minPax = Math.max(1, rate.minPax || 0, a.minPax || 0);
  if (pax < minPax) return { ...base, available: false, note: `This option needs at least ${minPax} guests.` };
  const maxPax = rate.maxPax || a.maxPax || 0;
  if (maxPax && pax > maxPax) return { ...base, available: false, note: `This option takes at most ${maxPax} guests per booking. Message us on WhatsApp for groups.` };

  const lines = [{ label: `Adult × ${adults}`, amount: r2(rate.adult * adults) }];
  if (children) lines.push({ label: `Child × ${children}`, amount: r2((rate.child || rate.adult) * children) });
  const total = r2(lines.reduce((s, l) => s + l.amount, 0));
  const was = rate.was > rate.adult ? r2(rate.was * adults + (rate.child || rate.adult) * children) : 0;
  const slots = (rate.slots ?? []).map((time) => ({ time }));
  const refundable = /^refund/i.test(rate.cancelPolicy);
  const hours = Math.max(1, rate.cancelDays || 1) * 24;
  const offset = c === 'KE' ? '+03:00' : '+04:00';
  const start = slots[0]?.time ?? '09:00';
  return {
    ...base,
    transferId: transferId(rate.transfer),
    slots,
    lines,
    total,
    wasTotal: was > total ? was : undefined,
    freeCancelUntil: refundable ? new Date(Date.parse(`${date}T${start}:00${offset}`) - hours * 3600_000).toISOString() : undefined,
    freeCancelHours: refundable ? hours : undefined,
  };
}

/** Prices one activity cart line with the live quote (used by cart_price and booking_create while those run on the site). */
export async function livePriceActivity(env: Env, i: CartItem): Promise<PricedItem> {
  const needs: PricedItem['needs'] = [];
  const q = await liveActivityQuote(env, { activityId: i.refId, optionId: i.optionId ?? '', transferId: i.transferId ?? 'none', date: i.date, ...i.pax });
  if (!q) return { key: i.key, error: 'This tour is no longer available.', needs };
  if (!q.available) return { key: i.key, error: q.note ?? 'Not available on this date.', needs };
  if (q.slots.length && i.time && !q.slots.some((s) => s.time === i.time)) return { key: i.key, error: `${i.time} is not available any more. Please pick another time.`, needs };
  if (q.transferId !== 'none') needs.push('pickup');
  return { key: i.key, price: { amount: q.total, currency: q.currency }, needs };
}

export const liveCountryOf = async (env: Env, activityId: string): Promise<CountryCode | undefined> => {
  const a = (await rawActivities(env)).find((x) => x.id === activityId);
  return a ? country(a.countryCode) : undefined;
};
