// Sample answers for every /api endpoint, used until the Bubble ov_* workflows exist.
// The logic mirrors what Bubble will do (see docs/bubble-endpoints.md) so the pages behave the same.
import type {
  ActivityCard, ActivityDetail, ActivityQuote, ModePrices, Booking, BookingItem, CartItem, CartPrice, GuestDetails, PackageCard,
  PackageDetail, PackageQuote, PickupLocations, Place, PricedItem, Rates, Rooms, Slot, TransferResult, TransferRoute, TransferSearch, User,
} from '../../shared/types';
import { ACTIVITIES, CATEGORIES, COUPONS, DESTINATIONS, MOCK_RATES, PACKAGES, PLACES, ROUTE_SLUGS, VEHICLES, ZONE_RATES } from './mock-data';

const CUR = 'AED';
const r2 = (n: number) => Math.round(n * 100) / 100;
const vatOf = (gross: number) => r2(gross - gross / 1.05);

/** Sample "from" prices per way of getting there, from each option's transfer choices. */
function modesOf(a: ActivityDetail): ModePrices {
  const m: ModePrices = {};
  const min = (f: (o: ActivityDetail['options'][number]) => number | null) => {
    const v = a.options.map(f).filter((x): x is number => x != null);
    return v.length ? aed(Math.min(...v)) : undefined;
  };
  m.direct = min((o) => (o.transfers.some((t) => t.id === 'none') ? o.adult.amount : null));
  m.sic = min((o) => { const t = o.transfers.find((x) => x.id === 'shared'); return t ? o.adult.amount + t.extra.amount : null; });
  m.pvt = min((o) => { const t = o.transfers.find((x) => x.id === 'private'); return t ? o.adult.amount + t.extra.amount / 2 : null; });
  m.pvtCar = min((o) => o.transfers.find((x) => x.id === 'private')?.extra.amount ?? null);
  return m;
}
const aed = (amount: number) => ({ amount: r2(amount), currency: CUR });
const SAMPLE_AREAS = [
  { id: 'ar_marina', name: 'Dubai Marina' }, { id: 'ar_downtown', name: 'Downtown Dubai' }, { id: 'ar_deira', name: 'Deira' },
  { id: 'ar_bur', name: 'Bur Dubai' }, { id: 'ar_jbr', name: 'JBR' }, { id: 'ar_palm', name: 'Palm Jumeirah' }, { id: 'ar_barsha', name: 'Al Barsha' },
];

/** Sample saved pickup places (a few hotels per sample area) so the checkout picker works without Bubble. */
const SAMPLE_PLACES: [string, string, string, number, number][] = [
  ['Address Dubai Marina', 'ar_marina', 'Hotel', 25.0782, 55.1401], ['Marina Byblos Hotel', 'ar_marina', 'Hotel', 25.0819, 55.1446],
  ['Rove Downtown', 'ar_downtown', 'Hotel', 25.1925, 55.2795], ['Address Downtown', 'ar_downtown', 'Hotel', 25.1938, 55.2797], ['Dubai Mall', 'ar_downtown', 'Mall', 25.1985, 55.2796],
  ['Crowne Plaza Deira', 'ar_deira', 'Hotel', 25.2707, 55.3270], ['Carlton Palace', 'ar_deira', 'Hotel', 25.2613, 55.3205], ['Al Khoory Sky Garden', 'ar_deira', 'Hotel', 25.2575, 55.3355],
  ['Park Regis Bur Dubai', 'ar_bur', 'Hotel', 25.2492, 55.3014], ['Royal Ascot Hotel', 'ar_bur', 'Hotel', 25.2592, 55.2914],
  ['Rixos Premium JBR', 'ar_jbr', 'Hotel', 25.0800, 55.1340], ['Atlantis The Palm', 'ar_palm', 'Hotel', 25.1304, 55.1171], ['Novotel Al Barsha', 'ar_barsha', 'Hotel', 25.1130, 55.1960],
];
export function pickupLocations(): PickupLocations {
  return {
    places: SAMPLE_PLACES.map(([name, areaId, type, lat, lng], i) => ({ id: `loc_${i + 1}`, name, type, areaId, lat, lng })),
    areas: Object.fromEntries(SAMPLE_AREAS.map((a) => [a.id, a.name])),
    google: false,
  };
}

export function toCard(a: ActivityDetail): ActivityCard {
  const { id, slug, citySlug, cityName, country, name, image, category, categorySlug, duration, rating, reviews, fromPrice, wasPrice, instant, freeCancellation, hotelPickup, badge, popular } = a;
  return { id, slug, citySlug, cityName, country, name, image, category, categorySlug, duration, rating, reviews, fromPrice, wasPrice, instant, freeCancellation, hotelPickup, badge, popular, modes: modesOf(a) };
}
export function toPackageCard(p: PackageDetail): PackageCard {
  const { id, slug, title, image, country, nights, days, cities, includes, fromPrice, wasPrice, badge, rating, reviews } = p;
  return { id, slug, title, image, country, nights, days, cities, includes, fromPrice, wasPrice, badge, rating, reviews };
}

// ---------- Catalogue ----------

export const destinations = () => DESTINATIONS;
export const categories = () => CATEGORIES;

export function activities(p: { city?: string; category?: string; country?: string }) {
  return ACTIVITIES.filter(
    (a) => (!p.city || a.citySlug === p.city) && (!p.category || a.categorySlug === p.category) && (!p.country || a.country === p.country),
  ).map(toCard);
}

export function activity(slug: string): ActivityDetail | null {
  const a = ACTIVITIES.find((x) => x.slug === slug);
  if (!a) return null;
  const related = ACTIVITIES.filter((x) => x.id !== a.id && x.citySlug === a.citySlug).slice(0, 4).map(toCard);
  const areas = a.country === 'AE' ? SAMPLE_AREAS : [];
  const options = a.options.map((o) => {
    const sh = o.transfers.find((t) => t.id === 'shared');
    const pr = o.transfers.find((t) => t.id === 'private');
    const modes: ('direct' | 'sic' | 'pvt')[] = [];
    if (o.transfers.some((t) => t.id === 'none')) modes.push('direct');
    if (sh && areas.length) modes.push('sic');
    if (pr && areas.length) modes.push('pvt');
    if (!modes.length) modes.push('direct');
    return {
      ...o,
      modes,
      sicByArea: sh && areas.length ? Object.fromEntries(areas.map((ar) => [ar.id, { adult: sh.extra.amount, child: sh.extra.amount }])) : undefined,
      pvtByArea: pr && areas.length ? Object.fromEntries(areas.map((ar) => [ar.id, [{ unit: pr.extra.amount, seats: 4, name: 'Sedan' }, { unit: r2(pr.extra.amount * 1.4), seats: 7, name: '7 Seater Van' }]])) : undefined,
    };
  });
  return { ...a, options, related, modes: modesOf(a), pickupAreas: areas, defaultAreaId: areas.find((x) => x.name === 'Bur Dubai')?.id };
}

const today = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10); // Dubai time
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

function slotsFor(a: ActivityDetail, date: string): Slot[] {
  const m = /^(\d{2}):\d{2} to (\d{2}):\d{2}$/.exec(a.timing ?? '');
  const [start, end] = m ? [Number(m[1]), Math.min(Number(m[2]) || 24, 23)] : [9, 18];
  const out: Slot[] = [];
  for (let h = start; h < end; h++) {
    for (const mm of ['00', '30']) {
      const n = hash(`${a.id}${date}${h}${mm}`) % 25;
      out.push({ time: `${String(h).padStart(2, '0')}:${mm}`, ...(n === 0 ? { soldOut: true } : n < 5 ? { left: n } : {}) });
    }
  }
  return out.slice(0, 12);
}

export function activityQuote(p: Record<string, unknown>): ActivityQuote | null {
  const a = ACTIVITIES.find((x) => x.id === p.activityId);
  if (!a) return null;
  const o = a.options.find((x) => x.id === p.optionId) ?? a.options[0];
  const mode = String(p.transferId || 'direct');
  const want = mode === 'sic' || mode === 'shared' ? 'shared' : mode === 'pvt' || mode === 'private' ? 'private' : 'none';
  const t = o.transfers.find((x) => x.id === want);
  if (!t) return { activityId: a.id, optionId: o.id, transferId: mode, date: String(p.date || ''), available: false, note: 'This way of getting there is not offered for this option.', slots: [], currency: CUR, lines: [], total: 0 };
  if (want !== 'none' && !p.areaId) return { activityId: a.id, optionId: o.id, transferId: mode, date: String(p.date || ''), available: false, note: 'Choose your pickup area to see the price.', slots: [], currency: CUR, lines: [], total: 0 };
  const date = String(p.date || today());
  const adults = Math.max(0, Number(p.adults) || 0);
  const children = Math.max(0, Number(p.children) || 0);
  const infants = Math.max(0, Number(p.infants) || 0);
  const pax = adults + children;
  const base: ActivityQuote = { activityId: a.id, optionId: o.id, transferId: want === 'none' ? 'direct' : want === 'shared' ? 'sic' : 'pvt', date, available: true, slots: [], currency: CUR, lines: [], total: 0 };
  if (date <= today()) return { ...base, available: false, note: 'Please choose a date from tomorrow.' };
  if (a.closedWeekdays.includes(weekday(date))) return { ...base, available: false, note: `Closed on ${['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][weekday(date)]}. Please pick another day.` };
  if (adults < 1) return { ...base, available: false, note: 'At least one adult is needed.' };
  if (pax < a.minPax) return { ...base, available: false, note: `This tour needs at least ${a.minPax} guests.` };
  const lines: { label: string; amount: number }[] = [];
  let was = 0;
  if (o.perVehicle) {
    const cars = Math.ceil(pax / (o.seats || 6));
    lines.push({ label: `${o.name} × ${cars} vehicle${cars > 1 ? 's' : ''}`, amount: r2(o.adult.amount * cars) });
  } else {
    lines.push({ label: `Adult × ${adults}`, amount: r2(o.adult.amount * adults) });
    if (children) lines.push({ label: `Child × ${children}`, amount: r2(o.child.amount * children) });
    if (infants && o.infant?.amount) lines.push({ label: `Infant × ${infants}`, amount: r2(o.infant.amount * infants) });
    if (o.wasAdult) was = o.wasAdult.amount * adults + o.child.amount * children;
  }
  if (t.extra.amount > 0) {
    const n = t.per === 'vehicle' ? Math.ceil(pax / (t.seats || 6)) : pax;
    lines.push({ label: t.per === 'vehicle' ? `${t.label} × ${n}` : `${t.label} × ${n} guest${n > 1 ? 's' : ''}`, amount: r2(t.extra.amount * n) });
    if (was) was += t.extra.amount * n;
  }
  const total = r2(lines.reduce((s, l) => s + l.amount, 0));
  const slots = o.timed ? slotsFor(a, date) : [];
  const hours = a.country === 'KE' ? 48 : 24;
  const offset = a.country === 'KE' ? '+03:00' : '+04:00';
  const start = slots.find((s) => !s.soldOut)?.time ?? (a.timing?.slice(0, 5) || '09:00');
  const freeCancelUntil = a.freeCancellation ? new Date(Date.parse(`${date}T${start}:00${offset}`) - hours * 3600_000).toISOString() : undefined;
  return { ...base, slots, lines, total, wasTotal: was > total ? r2(was) : undefined, freeCancelUntil, freeCancelHours: a.freeCancellation ? hours : undefined, country: a.country };
}

// ---------- Transfers ----------

const placeOut = ({ zone: _z, ...p }: (typeof PLACES)[number]): Place => p;
export const transferPlaces = () => PLACES.map(placeOut);

function zoneRate(a: string, b: string) {
  return ZONE_RATES[`${a}|${b}`] ?? ZONE_RATES[`${b}|${a}`] ?? null;
}

const HOURLY: Record<string, Record<number, number>> = { AE: { 5: 450, 10: 800 }, KE: { 5: 520, 10: 900 } };
const CHILD_SEAT = 25; // AED per seat per trip

/** Sample of what ov_transfer_search does. Returns an error sentence when the places don't fit the chosen type. */
export function transferSearch(s: TransferSearch): TransferResult | { error: string } | null {
  const mode = s.mode ?? 'airport';
  const from = PLACES.find((p) => p.id === s.from);
  const to = mode === 'hourly' ? from : PLACES.find((p) => p.id === s.to);
  if (!from || !to) return null;
  const fa = from.type === 'airport';
  const ta = to.type === 'airport';
  if (mode === 'airport' && fa === ta) return { error: 'For an airport transfer, either the pickup or the drop-off must be an airport.' };
  if (mode === 'local' && (from.city !== to.city || fa || ta)) return { error: 'Local transfers are within one city. Use Airport for airports, or Inter-city for another city.' };
  if (mode === 'intercity' && from.city === to.city) return { error: 'Both places are in the same city. Use Local or Airport instead.' };
  const hours = mode === 'hourly' ? (Number(s.hours) === 5 ? 5 : 10) : undefined;
  const withReturn = mode !== 'hourly' && !!s.returnDate;
  const seats = Math.max(0, Number(s.childSeats) || 0);
  const result: TransferResult = {
    mode, from: placeOut(from), to: placeOut(to), hours, withReturn, childSeats: seats,
    waitingMin: fa ? 60 : 15, freeCancelHours: 12, options: [],
  };
  let base: number;
  if (mode === 'hourly') {
    base = HOURLY[from.country][hours!];
    result.durationMin = hours! * 60;
  } else {
    const rate = from.zone === to.zone ? ([50, 15, 6] as [number, number, number]) : zoneRate(from.zone, to.zone);
    if (!rate) return result;
    [base, result.durationMin, result.distanceKm] = rate;
  }
  const legs = withReturn ? 2 : 1;
  const kenya = from.country === 'KE';
  const luggage = (Number(s.bags) || 0) + Math.ceil((Number(s.handBags) || 0) / 2);
  result.options = VEHICLES.filter((v) => !(kenya && v.vehicleClass === 'business'))
    .map((v) => ({
      id: `tr_${mode}_${from.zone}_${to.zone}_${v.vehicleClass}`,
      vehicleClass: v.vehicleClass,
      name: kenya && v.vehicleClass === 'suv' ? 'Safari 4x4' : v.name,
      models: kenya && v.vehicleClass === 'suv' ? 'Toyota Land Cruiser, pop-up roof' : v.models,
      image: v.image,
      pax: v.pax,
      bags: v.bags,
      inclusions: [
        ...(mode === 'hourly' ? [`${hours} hours, up to ${hours === 5 ? 100 : 200} km`, 'Stops anywhere in the city'] : []),
        ...(fa ? ['Flight tracking'] : []),
        ...(withReturn ? ['Return trip included'] : []),
        ...(seats ? [`${seats} child seat${seats > 1 ? 's' : ''}`] : []),
        ...v.inclusions,
      ],
      price: { amount: Math.round(base * v.factor) * legs + seats * CHILD_SEAT * legs, currency: CUR },
    }))
    .filter((v) => v.pax >= (Number(s.pax) || 1) && v.bags >= luggage);
  if (result.options[0]) result.options[0].bestValue = true;
  return result;
}

const isResult = (r: ReturnType<typeof transferSearch>): r is TransferResult => !!r && !('error' in r);

export function transferRoutes(): TransferRoute[] {
  return ROUTE_SLUGS.flatMap((r) => {
    const res = transferSearch({ mode: r.mode, from: r.from, to: r.to, date: '', time: '', pax: 1, bags: 0, hours: r.hours });
    if (!isResult(res)) return [];
    return [{ slug: r.slug, mode: r.mode, hours: r.hours, from: res.from, to: res.to, durationMin: res.durationMin ?? 0, distanceKm: res.distanceKm, fromPrice: res.options[0]?.price ?? { amount: 0, currency: CUR } }];
  });
}

// ---------- Packages ----------

export const packages = (p: { country?: string }) => PACKAGES.filter((x) => !p.country || x.country === p.country).map(toPackageCard);
export const packageDetail = (slug: string) => PACKAGES.find((p) => p.slug === slug) ?? null;

export function packageQuote(p: Record<string, unknown>): PackageQuote | null {
  const pk = PACKAGES.find((x) => x.id === p.packageId);
  if (!pk) return null;
  const date = String(p.date || '');
  const rooms: Rooms = {
    rooms: Math.max(1, Number(p.rooms) || 1), adults: Math.max(0, Number(p.adults) || 0), childrenWithBed: Number(p.childrenWithBed) || 0,
    childrenNoBed: Number(p.childrenNoBed) || 0, infants: Number(p.infants) || 0,
  };
  const base: PackageQuote = { packageId: pk.id, date, available: true, currency: CUR, lines: [], total: 0 };
  if (!date || date <= today()) return { ...base, available: false, note: 'Please choose a start date from tomorrow.' };
  if (pk.validTill && date > pk.validTill) return { ...base, available: false, note: `Prices are available for travel until ${pk.validTill}. Ask us on WhatsApp for later dates.` };
  if (rooms.adults < pk.minPax && rooms.adults + rooms.childrenWithBed < pk.minPax) return { ...base, available: false, note: `This package needs at least ${pk.minPax} guests.` };
  if (rooms.adults + rooms.childrenWithBed > rooms.rooms * 3) return { ...base, available: false, note: 'Up to 3 guests with a bed per room. Please add a room.' };
  const per = pk.fromPrice.amount;
  const single = Math.max(0, rooms.rooms * 2 - rooms.adults) * Math.round(per * 0.45);
  const lines = [{ label: `Adult × ${rooms.adults} (twin share)`, amount: per * rooms.adults }];
  if (rooms.childrenWithBed) lines.push({ label: `Child with bed × ${rooms.childrenWithBed}`, amount: Math.round(per * 0.75) * rooms.childrenWithBed });
  if (rooms.childrenNoBed) lines.push({ label: `Child without bed × ${rooms.childrenNoBed}`, amount: Math.round(per * 0.5) * rooms.childrenNoBed });
  if (single > 0 && rooms.adults >= rooms.rooms) lines.push({ label: 'Single room supplement', amount: single });
  const total = lines.reduce((s, l) => s + l.amount, 0);
  const was = pk.wasPrice ? pk.wasPrice.amount * rooms.adults : 0;
  return { ...base, lines, total, wasTotal: was > total ? was : undefined };
}

// ---------- Cart ----------

function priceItem(i: CartItem): PricedItem {
  const needs: PricedItem['needs'] = [];
  if (i.kind === 'activity') {
    const q = activityQuote({ activityId: i.refId, optionId: i.optionId, transferId: i.transferId, areaId: i.areaId, date: i.date, ...i.pax });
    if (!q) return { key: i.key, error: 'This tour is no longer available.', needs };
    if (!q.available) return { key: i.key, error: q.note ?? 'Not available on this date.', needs };
    if (q.slots.length && i.time && q.slots.find((s) => s.time === i.time)?.soldOut) return { key: i.key, error: `${i.time} is sold out. Please pick another time.`, needs };
    if (i.transferId && i.transferId !== 'none' && i.transferId !== 'direct') needs.push('pickup');
    return { key: i.key, price: { amount: q.total, currency: q.currency }, needs };
  }
  if (i.kind === 'transfer') {
    const res = transferSearch({
      mode: i.mode ?? 'airport', from: i.fromId ?? '', to: i.toId ?? '', date: i.date, time: i.time ?? '', pax: i.pax.adults + i.pax.children,
      bags: i.bags ?? 0, handBags: i.handBags, childSeats: i.childSeats, hours: i.hours, returnDate: i.returnDate, returnTime: i.returnTime,
    });
    const v = isResult(res) ? res.options.find((o) => o.id === i.refId) : undefined;
    if (!isResult(res) || !v) return { key: i.key, error: 'This car is not available for your group any more.', needs };
    if (i.date <= today()) return { key: i.key, error: 'Please choose a date from tomorrow.', needs };
    if (res.from.type === 'airport' || res.to.type === 'airport') needs.push('flight');
    if (res.from.type !== 'airport') needs.push('pickup');
    if (res.mode !== 'hourly' && res.to.type !== 'airport') needs.push('dropoff');
    return { key: i.key, price: v.price, needs };
  }
  const q = packageQuote({ packageId: i.refId, date: i.date, ...(i.rooms ?? {}) });
  if (!q?.available) return { key: i.key, error: q?.note ?? 'This package is not available.', needs };
  needs.push('flight');
  return { key: i.key, price: { amount: q.total, currency: q.currency }, needs };
}

/** `pre` holds lines already priced elsewhere (real Bubble activities), keyed by cart key. */
export function cartPrice(items: CartItem[], coupon?: string, pre?: Map<string, PricedItem>): CartPrice {
  const priced = items.map((i) => pre?.get(i.key) ?? priceItem(i));
  const subtotal = r2(priced.reduce((s, p) => s + (p.price?.amount ?? 0), 0));
  const code = (coupon ?? '').trim().toUpperCase();
  let discount = 0;
  let couponApplied: string | undefined;
  let couponError: string | undefined;
  if (code) {
    const c = COUPONS[code];
    if (!c) couponError = 'This code is not valid.';
    else if (subtotal < c.min) couponError = `This code needs a total of at least AED ${c.min}.`;
    else {
      discount = r2((subtotal * c.pct) / 100);
      couponApplied = code;
    }
  }
  const total = r2(subtotal - discount);
  return { currency: CUR, items: priced, subtotal, discount, total, vat: vatOf(total), couponApplied, couponError };
}

export const rates = (): Rates => ({ base: CUR, rates: MOCK_RATES, updated: today() });

// ---------- Login and bookings (kept in memory: a sample only) ----------

const users = new Map<string, User>();
const bookings = new Map<string, Booking[]>();

/** Sample bookings are also saved in D1 by the router (Cloudflare runs many copies of the Worker). */
export const setUserBookings = (uid: string, list: Booking[]) => bookings.set(uid, list);
export const userBookings = (uid: string) => bookings.get(uid) ?? [];

export function otpSend(_email: string) {
  return { sent: true, hint: 'Sample mode: the code is 123456.' };
}

export function otpVerify(email: string, code: string, name: string): User | null {
  if (code !== '123456') return null;
  const id = `mock_${hash(email)}`;
  const u = users.get(id) ?? { id, name: name || email.split('@')[0], email, emailVerified: true };
  users.set(id, u);
  return u;
}

export const me = (uid: string) => users.get(uid) ?? { id: uid, name: 'Guest', email: 'guest@example.com', emailVerified: true };

export function bookingCreate(uid: string, email: string, items: CartItem[], guest: GuestDetails, coupon?: string, pre?: Map<string, PricedItem>, countries?: Map<string, BookingItem['country']>): Booking | { error: string } {
  const price = cartPrice(items, coupon, pre);
  const bad = price.items.find((p) => p.error);
  if (bad) return { error: bad.error! };
  if (!items.length) return { error: 'Your cart is empty.' };
  const id = `OV-26${String(Date.now()).slice(-6)}`;
  const dates = items.map((i) => i.date).sort();
  const lineItems: BookingItem[] = items.map((i, n) => ({
    id: `${id}-${n + 1}`,
    kind: i.kind,
    title: i.kind === 'transfer' ? (i.mode === 'hourly' ? `${i.hours === 5 ? 'Half' : 'Full'}-day car with driver, ${i.fromName}` : `${i.fromName} → ${i.toName}${i.returnDate ? ' (return)' : ''}`) : i.title,
    image: i.image,
    date: i.date,
    time: i.time,
    summary: [i.optionName ?? (i.kind === 'transfer' ? i.title : ''), i.kind === 'activity' ? i.transferName : '', paxText(i)].filter(Boolean).join(' · '),
    status: 'confirmed',
    price: price.items[n].price!,
    country: countries?.get(i.key) ?? (i.kind === 'activity' ? ACTIVITIES.find((a) => a.id === i.refId)?.country : i.kind === 'transfer' ? PLACES.find((p) => p.id === i.fromId)?.country : PACKAGES.find((p) => p.id === i.refId)?.country),
  }));
  const scale = price.subtotal ? price.total / price.subtotal : 1;
  for (const li of lineItems) li.price = { ...li.price, amount: r2(li.price.amount * scale) };
  const b: Booking = {
    id, createdAt: new Date().toISOString(), status: 'pending_payment', firstDate: dates[0], lastDate: dates[dates.length - 1],
    items: lineItems, total: { amount: price.total, currency: price.currency }, paid: false,
    expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
    lead: { name: `${guest.firstName} ${guest.lastName}`.trim(), email, mobile: guest.mobile },
  };
  bookings.set(uid, [b, ...(bookings.get(uid) ?? [])]);
  return b;
}

const paxText = (i: CartItem) => {
  if (i.rooms) return `${i.rooms.rooms} room${i.rooms.rooms > 1 ? 's' : ''} · ${i.rooms.adults} adult${i.rooms.adults > 1 ? 's' : ''}${i.rooms.childrenWithBed + i.rooms.childrenNoBed ? `, ${i.rooms.childrenWithBed + i.rooms.childrenNoBed} child` : ''}`;
  const p = i.pax;
  return [`${p.adults} adult${p.adults > 1 ? 's' : ''}`, p.children ? `${p.children} child${p.children > 1 ? 'ren' : ''}` : '', p.infants ? `${p.infants} infant${p.infants > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
};

const find = (uid: string, id: string) => (bookings.get(uid) ?? []).find((b) => b.id === id) ?? null;

export const bookingsList = (uid: string) => bookings.get(uid) ?? [];
export const bookingDetail = (uid: string, id: string) => find(uid, id);

export function paymentLinkCreate(uid: string, id: string, origin: string) {
  const b = find(uid, id);
  if (!b) return null;
  if (b.paid) return { paid: true };
  return { url: `${origin}/payment/return?booking=${encodeURIComponent(id)}&sample=1` };
}

export function paymentVerify(uid: string, id: string) {
  const b = find(uid, id);
  if (!b) return null;
  if (!b.paid) {
    b.paid = true;
    b.payment = { id: `NMD-${hash(id)}`, method: 'Apple Pay', amount: b.total.amount, currency: b.total.currency, paidAt: new Date().toISOString() };
    b.invoiceNo = `OV-INV-${id.slice(3)}`;
    b.expiresAt = undefined;
    for (const it of b.items) {
      const onRequest = it.kind === 'package' || ACTIVITIES.find((a) => a.name === it.title)?.instant === false;
      it.status = onRequest ? 'on_request' : 'confirmed';
      if (!onRequest) it.voucher = { ref: it.id, pickupTime: it.time, notes: 'Show this voucher on your phone.' };
    }
    b.status = b.items.some((i) => i.status === 'on_request') ? 'on_request' : 'confirmed';
  }
  return { paid: true, status: b.status, first: true };
}

export function bookingCancel(uid: string, id: string) {
  const b = find(uid, id);
  if (!b) return null;
  if (b.paid) return { cancelled: false, requested: true, message: 'We have your cancellation request. Our team will confirm the refund by email within 24 hours.' };
  b.status = 'cancelled';
  for (const i of b.items) i.status = 'cancelled';
  return { cancelled: true };
}
