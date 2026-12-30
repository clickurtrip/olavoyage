// One entry point for every /api/<endpoint> call.
// - Sample mode (no Bubble settings, or the Bubble workflow isn't built yet): answers from ./mock.ts.
// - Live mode: forwards to the matching Bubble backend workflow (ov_*) with the private token.
// Logged-in endpoints read the Bubble user id and email from the signed session cookie and pass them
// to Bubble themselves, so the browser can never act as another customer.
import type {
  Booking, CartItem, CountryCode, PackageQuote, PricedItem, GuestDetails, PackageCard, PackageDetail, Place, TransferRoute, User,
} from '../../shared/types';
import { BubbleError, callBubble } from './bubble';
import { cached, purgeAll } from './cache';
import type { Env } from './env';
import { dropSnapshots, snapshot, SNAPSHOT_AGE } from './snapshot';
import { useMock } from './env';
import { error, json, readParams } from './http';
import * as mock from './mock';
import { liveActivities, liveActivity, liveActivityQuote, liveCountryOf, liveDestinations, livePriceActivity } from './live-activities';
import type { Session } from './session';
import { clearSessionCookie, clearWhoCookie, createSessionCookie, readSession, whoCookie } from './session';
import { clearWaCookie, waDone, waForward, waLoginOn, waStart, waState, waWebhook } from './wa-login';
import { canSend, clearChallengeCookie, createChallenge, verifyChallenge } from './otp';
import { bookingEmail, MailError, opsEmail, otpEmail, sendMail } from './mailer';
import { getSettings } from './admin/store';
import { saveLead } from './admin/store';
import { chat } from './chat';
import { packageData, packageRequest, toCard } from './live-packages';
import { packageQuote } from './package-pricing';
import { liveTransferPlaces, liveTransferRoutes, liveTransferSearch, livePriceTransfer, transferData, transferLegs } from './live-transfers';
import { activityCostEstimate, findPartner, listSales, partnerByEmail, partnerCartPrice, partnerUrl, totals } from './partners';
import { googleReviews } from './reviews';
import { reviewable, reviewsFor, submitReview } from './product-reviews';
import { checkPickups, livePickupLocations, placeResolve, placeSearch } from './pickup';
import { isBookingRef, liveBookingCreate, liveBookingDetail, liveBookingsList, livePaymentLink, livePaymentVerify } from './live-booking';

type Ctx = {
  request: Request;
  env: Env;
  params: Record<string, unknown>;
  uid: string | null;
  origin: string;
  /** True when this endpoint answers from the sample data. */
  mock: boolean;
  session: Session | null;
};
type Handler = (ctx: Ctx) => Promise<Response | unknown>;

/**
 * Endpoints already built in Bubble. Add a name here once its ov_* workflow is live on the
 * Bubble version BUBBLE_API_BASE points to; until then it keeps using the sample data.
 */
const BUBBLE_LIVE = new Set<string>(['activities', 'login', 'pickup_locations', 'booking']);

/**
 * "activities" switches the whole activity side together: destinations, listings, detail pages,
 * live quotes and the price of activity lines in the cart (Bubble: ov_activities_list + ov_activity_detail).
 */
const activitiesLive = (env: Env) => !useMock(env) && BUBBLE_LIVE.has('activities');
/** "login": travellers are found or created in Bubble (ov_customer_login) as Ola Voyage B2C customers. */
const loginLive = (env: Env) => !useMock(env) && BUBBLE_LIVE.has('login');
/** Real bookings in ClickUrTrip + Nomod payment (activities). */
const bookingLive = (env: Env) => !useMock(env) && BUBBLE_LIVE.has('booking');

/** Prices real activity lines with the live quote, so the sample cart and booking flow still work with Bubble activities. */
async function preprice(env: Env, items: CartItem[]) {
  const pre = new Map<string, PricedItem>();
  const countries = new Map<string, CountryCode | undefined>();
  const t = items.some((x) => x.kind === 'transfer') ? await liveTransfers(env) : null;
  if (t) for (const i of items.filter((x) => x.kind === 'transfer')) pre.set(i.key, await livePriceTransfer(env, t, i));
  for (const i of items.filter((x) => x.kind === 'package')) {
    if (!(await isLivePackage(env, i.refId))) continue;
    const q = await packageQuote(env, { packageId: i.refId, date: i.date, ...(i.rooms ?? { rooms: 1, adults: i.pax.adults, childrenWithBed: i.pax.children, childrenNoBed: 0, infants: i.pax.infants ?? 0 }), removed: i.removed, added: i.added }).catch(() => null);
    pre.set(i.key, q?.available ? { key: i.key, price: { amount: q.total, currency: q.currency }, needs: [] } : { key: i.key, error: q?.note ?? 'This package needs a price check. Please send a request from the package page.', needs: [] });
  }
  if (!activitiesLive(env)) return { pre, countries };
  for (const i of items.filter((x) => x.kind === 'activity')) {
    pre.set(i.key, await livePriceActivity(env, i));
    countries.set(i.key, await liveCountryOf(env, i.refId));
  }
  return { pre, countries };
}

/** Today's ClickUrTrip cost of a cart line (for the partner discount preview; 0 = unknown, so no discount). */
async function itemCost(env: Env, i: CartItem, sell: number): Promise<number> {
  if (i.kind === 'activity') return activitiesLive(env) ? activityCostEstimate(sell) : 0;
  if (i.kind === 'transfer') {
    const t = await liveTransfers(env);
    const r = t ? await transferLegs(env, t, i) : null;
    return r && 'legs' in r ? r.legs.reduce((a, l) => a + l.cost, 0) : 0;
  }
  if (i.kind === 'package' && (await isLivePackage(env, i.refId))) {
    const q = await packageQuote(env, { packageId: i.refId, date: i.date, ...(i.rooms ?? { rooms: 1, adults: i.pax.adults, childrenWithBed: i.pax.children, childrenNoBed: 0, infants: i.pax.infants ?? 0 }), removed: i.removed, added: i.added }).catch(() => null);
    return Number((q as { cost?: number } | null)?.cost) || 0;
  }
  return 0;
}

const API_VERSION = 'ov-api-2026-11-28';
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const secureOf = (request: Request) => new URL(request.url).protocol === 'https:';
const isResponse = (v: unknown): v is Response => v instanceof Response;

/** Bubble may return lists inside a named key ({ activities: [...] }); the site uses the plain list. */
const listOf = <T>(data: unknown, key: string): T[] =>
  (Array.isArray(data) ? data : ((data as Record<string, unknown> | null)?.[key] ?? [])) as T[];

/** Short "source / medium · campaign" line plus the full JSON, stored on the ClickUrTrip query. */
function attributionForBubble(a: unknown): { source?: string; attribution?: string } {
  if (!a || typeof a !== 'object') return {};
  const { first, last } = a as { first?: Record<string, string>; last?: Record<string, string> };
  const t = last ?? first;
  if (!t) return {};
  const src = t.utm_source || t.source || 'direct';
  const med = t.utm_medium || t.medium || '';
  const line = [`${src}${med ? ` / ${med}` : ''}`, t.utm_campaign, t.landing?.split('?')[0], t.device].filter(Boolean).join(' · ');
  return { source: line.slice(0, 300), attribution: JSON.stringify(a).slice(0, 5000) };
}

// ---------- Cached public catalogue (same answer for everyone) ----------

const loadDestinations = (env: Env) =>
  cached('destinations', {}, async () =>
    activitiesLive(env) ? liveDestinations(env) : mock.destinations(),
  );

const loadActivities = (env: Env, p: { city?: string; category?: string; country?: string }) =>
  cached('activities', p, async () =>
    activitiesLive(env) ? liveActivities(env, p) : mock.activities(p),
  );

const loadActivity = (env: Env, slug: string) =>
  cached('activity', { slug }, async () =>
    activitiesLive(env) ? liveActivity(env, slug) : mock.activity(slug),
  );

/** ClickUrTrip transfer rates (null = not available yet: the site keeps its sample transfers, kept out of Google). */
const liveTransfers = async (env: Env) => (useMock(env) ? null : transferData(env));

const loadPlaces = (env: Env) =>
  cached('transfer_places', {}, async (): Promise<Place[]> => {
    const d = await liveTransfers(env);
    return d ? liveTransferPlaces(env, d) : mock.transferPlaces();
  });

const loadRoutes = (env: Env) =>
  cached('transfer_routes', {}, async (): Promise<TransferRoute[]> => {
    const d = await liveTransfers(env);
    return d ? liveTransferRoutes(d) : mock.transferRoutes();
  });

/** ClickUrTrip packages marked "OV Online" (null = none yet: the site keeps its sample packages, kept out of Google). */
const livePackages = async (env: Env) => (useMock(env) ? null : packageData(env));
/** True for a ClickUrTrip package (priced and booked live); false for the sample packages. */
const isLivePackage = async (env: Env, id: string) => !!id && !!(await livePackages(env))?.some((x) => x.id === id);

const loadPackages = (env: Env, p: { country?: string }) =>
  cached('packages', p, async (): Promise<PackageCard[]> => {
    const d = await livePackages(env);
    return d ? d.filter((x) => !p.country || x.country === p.country).map(toCard) : mock.packages(p);
  });

const loadPackage = (env: Env, slug: string) =>
  cached('package', { slug }, async (): Promise<PackageDetail | null> => {
    const d = await livePackages(env);
    return d ? (d.find((x) => x.slug === slug) ?? null) : mock.packageDetail(slug);
  });

const PUBLIC_CACHED: Record<string, Handler> = {
  destinations: async ({ env }) => loadDestinations(env),
  categories: async () => mock.categories(),
  activities: async ({ env, params }) => loadActivities(env, { city: str(params.city), category: str(params.category), country: str(params.country) }),
  activity: async ({ env, params }) => (await loadActivity(env, str(params.slug))) ?? error(404, "We couldn't find that experience.", 'not_found'),
  transfer_places: async ({ env }) => loadPlaces(env),
  transfer_routes: async ({ env }) => loadRoutes(env),
  packages: async ({ env, params }) => loadPackages(env, { country: str(params.country) }),
  package: async ({ env, params }) => (await loadPackage(env, str(params.slug))) ?? error(404, "We couldn't find that package.", 'not_found'),
  pickup_locations: async ({ env, mock: m }) => (m ? mock.pickupLocations() : livePickupLocations(env)),
  /** Google rating and latest reviews (null when not available: the site hides the block). */
  google_reviews: async ({ env }) => googleReviews(env),
  /** Guest reviews of one product page (kind + page path). */
  reviews: async ({ env, params }) => reviewsFor(env, str(params.kind), str(params.url)),
  rates: async ({ env, mock: m }) => cached('rates', { v: 2 }, async () => (m ? mock.rates() : snapshot(env, 'ov_rates:v1', SNAPSHOT_AGE.prices, () => callBubble(env, 'ov_rates', {})))),
};

// ---------- Public, live (prices and availability change) ----------

const PUBLIC: Record<string, Handler> = {
  /** Partner link (olavoyage.ae/?p=…): gives the code to put in the cart's code box. */
  partner_resolve: async ({ env, params }) => {
    const p = await findPartner(env, { link: str(params.link) });
    return p ? { code: p.code, name: p.name } : error(404, 'Unknown partner link.', 'not_found');
  },
  /** Chat assistant: answers with the same data the pages use (never ClickUrTrip names). */
  chat: async (ctx) =>
    chat(ctx.env, ctx.params, ctx.request, async (endpoint, params) => {
      const h = PUBLIC_CACHED[endpoint] ?? (endpoint === 'activity_quote' ? PUBLIC.activity_quote : undefined);
      if (!h) throw new Error(`chat cannot use ${endpoint}`);
      const r = await h({ ...ctx, params, uid: null, session: null, mock: useMock(ctx.env) || !BUBBLE_LIVE.has(endpoint) });
      if (isResponse(r)) return r.ok ? r.json() : null;
      return r;
    }),

  activity_quote: async ({ env, params }) => {
    const p = {
      activityId: str(params.activityId), optionId: str(params.optionId), transferId: str(params.transferId), areaId: str(params.areaId), date: str(params.date),
      adults: num(params.adults, 1), children: num(params.children), infants: num(params.infants),
    };
    const q = activitiesLive(env) ? await liveActivityQuote(env, p) : mock.activityQuote(p);
    return q ?? error(404, "We couldn't find that experience.", 'not_found');
  },

  transfer_search: async ({ env, params, mock: m }) => {
    const modes = ['airport', 'local', 'intercity', 'hourly'] as const;
    const mode = (modes as readonly string[]).includes(str(params.mode)) ? (str(params.mode) as (typeof modes)[number]) : 'airport';
    const p = {
      mode, from: str(params.from), to: mode === 'hourly' ? str(params.from) : str(params.to), date: str(params.date), time: str(params.time),
      pax: num(params.pax, 1), bags: num(params.bags), handBags: num(params.handBags), childSeats: num(params.childSeats),
      hours: mode === 'hourly' ? (num(params.hours, 10) === 5 ? 5 : 10) : undefined,
      returnDate: mode === 'hourly' ? '' : str(params.returnDate), returnTime: str(params.returnTime),
    };
    if (!p.from || !p.to) return error(400, mode === 'hourly' ? 'Please choose where we pick you up.' : 'Please choose where we pick you up and where you are going.', 'missing_places');
    if (mode !== 'hourly' && p.from === p.to) return error(400, 'Pickup and drop-off are the same place.', 'same_place');
    if (p.returnDate && p.returnDate < p.date) return error(400, 'The return date is before the pickup date.', 'bad_return');
    const live = await liveTransfers(env);
    const r = live ? await liveTransferSearch(env, live, p) : mock.transferSearch(p);
    if (r && 'error' in r && r.error) return error(400, String(r.error), 'wrong_type');
    return r ?? error(404, "We don't cover that route yet. Chat with us or email info@olavoyage.ae for a quote.", 'no_route');
  },

  package_quote: async ({ env, params }) => {
    const p = {
      packageId: str(params.packageId), date: str(params.date), rooms: num(params.rooms, 1), adults: num(params.adults, 2),
      childrenWithBed: num(params.childrenWithBed), childrenNoBed: num(params.childrenNoBed), infants: num(params.infants),
    };
    const ids = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((x) => /^[0-9x]+$/.test(x)).slice(0, 40) : []);
    if (p.date && (!/^\d{4}-\d{2}-\d{2}$/.test(p.date) || p.date <= new Date().toISOString().slice(0, 10))) return error(400, 'Please pick a date from tomorrow.', 'bad_date');
    if (p.rooms < 1 || p.rooms > 6 || p.adults < 1 || p.adults + p.childrenWithBed + p.childrenNoBed > 30) return error(400, 'Please check rooms and guests.', 'bad_guests');
    const live = await isLivePackage(env, p.packageId);
    const q = live ? await packageQuote(env, { ...p, removed: ids(params.removed), added: ids(params.added) }) : mock.packageQuote(p);
    if (!q) return error(404, "We couldn't find that package.", 'not_found');
    const { cost: _cost, ...pub } = q as PackageQuote & { cost?: number };
    return pub;
  },

  /** Re-prices the whole cart (never trusts browser prices). */
  cart_price: async ({ env, params, mock: m }) => {
    const items = Array.isArray(params.items) ? (params.items as CartItem[]).slice(0, 20) : [];
    const coupon = str(params.coupon);
    if (!m) return callBubble(env, 'ov_cart_price', { items: JSON.stringify(items), coupon });
    const { pre } = await preprice(env, items);
    // Live: the only codes are BnB partner codes (discount = their share of our margin on each line).
    if (bookingLive(env) && coupon.trim()) return partnerCartPrice(env, items, mock.cartPrice(items, '', pre), coupon, (i, p) => itemCost(env, i, p.price?.amount ?? 0));
    return mock.cartPrice(items, coupon, pre);
  },

  otp_send: async ({ env, params, mock: m, request }) => {
    const email = str(params.email).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return error(400, 'Please enter a valid email address.', 'invalid_email');
    if (m && !env.ZEPTOMAIL_TOKEN) return mock.otpSend(email);
    if (!(await canSend(email))) return error(429, 'Please wait 30 seconds before asking for another code.', 'too_soon');
    if (!env.ZEPTOMAIL_TOKEN) return error(503, 'Email login is not available right now. Please try again later.', 'mail_not_ready');
    const { code, cookie } = await createChallenge(env, email, secureOf(request));
    await sendMail(env, { email }, `${code} is your Ola Voyage login code`, otpEmail(code));
    return json({ sent: true }, { headers: { 'set-cookie': cookie } });
  },

  otp_verify: async ({ env, params, request }) => {
    const email = str(params.email).trim().toLowerCase();
    const code = str(params.code).trim();
    const name = str(params.name).trim();
    const secure = secureOf(request);
    if (!env.ZEPTOMAIL_TOKEN) {
      // No email service yet: sample code 123456 (preview only).
      if (!mock.otpVerify(email, code, name)) return error(401, 'That code is not right. Please check and try again.', 'invalid_otp');
    } else {
      const check = await verifyChallenge(env, request, email, code);
      if (check !== 'ok') {
        const messages: Record<string, [number, string]> = {
          no_code: [400, 'Please ask for a new code.'],
          expired: [400, 'That code has expired. Please ask for a new one.'],
          wrong: [401, 'That code is not right. Please check and try again.'],
          locked: [429, 'Too many wrong tries. Please ask for a new code.'],
        };
        const [status, message] = messages[check];
        return error(status, message, `otp_${check}`);
      }
    }
    const extra = env.ZEPTOMAIL_TOKEN ? [clearChallengeCookie()] : [];
    return loginByEmail(env, email, name, secure, extra);
  },

  // ---------- WhatsApp login (guest sends the code to our WhatsApp number; see wa-login.ts) ----------

  wa_start: async ({ env, params, request }) => {
    if (!waLoginOn(env)) return error(503, 'WhatsApp login is not available right now. Please log in with your email.', 'wa_off');
    const r = await waStart(env, str(params.mobile), secureOf(request), request.headers.get('cf-connecting-ip') ?? '');
    if ('error' in r) return error(400, r.error ?? '', 'wa_start');
    return json({ link: r.link, code: r.code, expiresIn: r.expiresIn }, { headers: { 'set-cookie': r.cookie } });
  },

  wa_poll: async ({ env, request }) => {
    if (!waLoginOn(env)) return error(503, 'WhatsApp login is not available right now.', 'wa_off');
    const s = await waState(env, request);
    if (s.state !== 'verified') return { state: s.state };
    if (!s.email) return { state: 'need_email' };
    if (!(await waDone(env, request))) return { state: 'none' };
    return loginByEmail(env, s.email, s.name ?? '', secureOf(request), [clearWaCookie()], s.mobile);
  },

  /** First WhatsApp login: the guest confirms their email once with the normal email code, then the mobile is linked. */
  wa_finish: async ({ env, params, request }) => {
    const email = str(params.email).trim().toLowerCase();
    const name = str(params.name).trim();
    const s = await waState(env, request);
    if (s.state !== 'verified') return error(400, 'Your WhatsApp check has expired. Please start again.', 'wa_expired');
    const check = env.ZEPTOMAIL_TOKEN ? await verifyChallenge(env, request, email, str(params.code).trim()) : mock.otpVerify(email, str(params.code).trim(), name) ? 'ok' : 'wrong';
    if (check !== 'ok') return error(check === 'wrong' ? 401 : 400, check === 'wrong' ? 'That code is not right. Please check and try again.' : 'Please ask for a new email code.', `otp_${check}`);
    if (!(await waDone(env, request, { mobile: s.mobile, email, name }))) return error(400, 'Your WhatsApp check has expired. Please start again.', 'wa_expired');
    return loginByEmail(env, email, name, secureOf(request), [clearChallengeCookie(), clearWaCookie()], s.mobile);
  },

  logout: async () => {
    const headers = new Headers();
    headers.append('set-cookie', clearSessionCookie());
    headers.append('set-cookie', clearWhoCookie());
    return json({ ok: true }, { headers });
  },

  /** Bubble calls this when staff change a rate, an activity or a package. */
  cache_purge: async ({ env, request }) => {
    const auth = request.headers.get('authorization');
    if (!env.CACHE_PURGE_SECRET || auth !== `Bearer ${env.CACHE_PURGE_SECRET}`) return error(401, 'Unauthorized');
    await purgeAll();
    await dropSnapshots(env); // every location: the next visitor anywhere gets fresh prices
    return { purged: true };
  },

  /**
   * Nomod's webhook (backup for customers who close the browser before returning).
   * The body is never trusted: we only read the booking reference and ask Bubble, which asks Nomod.
   */
  nomod_webhook: async ({ env, params, request, mock: m }) => {
    // Nomod shows our reply in its webhook log, so say which check failed (never the key itself).
    const key = (new URL(request.url).searchParams.get('key') ?? '').trim();
    const want = (env.NOMOD_WEBHOOK_KEY ?? '').trim();
    if (!want) return error(401, 'Webhook key is not set on the website');
    if (!key) return error(401, 'Webhook address has no ?key=');
    if (key !== want) return error(401, `Webhook key does not match (got ${key.length} characters, expected ${want.length})`);
    if (bookingLive(env)) {
      // Nomod's payload shape varies by event; take the first value that looks like one of our file numbers.
      const find = (v: unknown, depth = 0): string => {
        if (typeof v === 'string') return isBookingRef(v) ? v : '';
        if (!v || typeof v !== 'object' || depth > 4) return '';
        if (Array.isArray(v)) { for (const x of v) { const hit = find(x, depth + 1); if (hit) return hit; } return ''; }
        // Our booking number is sent to Nomod as the item SKU (data.items[0].sku).
        for (const k of ['reference_id', 'referenceId', 'booking', 'sku', 'metadata', 'checkout', 'data', 'object', 'items']) {
          const hit = find((v as Record<string, unknown>)[k], depth + 1);
          if (hit) return hit;
        }
        return '';
      };
      const ref = find(params);
      if (!ref) return { ok: true, ignored: true };
      const r = await livePaymentVerify(env, ref);
      if (r?.first && env.ZEPTOMAIL_TOKEN) await mailBooking(env, r.email, r.booking.lead.name, r.booking);
      return { ok: true };
    }
    const data = (params.data ?? params) as Record<string, unknown>;
    const booking = str(data.reference_id ?? data.referenceId ?? (data.metadata as Record<string, unknown> | undefined)?.booking);
    if (!/^OV-\d+$/.test(booking) || m) return { ok: true, ignored: true };
    const r = await callBubble<{ paid?: boolean; first?: boolean; email?: string; name?: string; booking?: Booking }>(env, 'ov_payment_verify', { booking, source: 'webhook' });
    if (r?.paid && r.first && r.email && r.booking) await mailBooking(env, r.email, r.name, r.booking);
    return { ok: true };
  },
};

/** Finds or creates the traveller in ClickUrTrip by email (Ola Voyage B2C customer) and starts the session. */
async function loginByEmail(env: Env, email: string, name: string, secure: boolean, extra: string[] = [], mobile?: string) {
  if (!loginLive(env)) {
    const u = mock.otpVerify(email, '123456', name)!;
    return loggedIn(env, { ...u, mobile: mobile ? `+${mobile}` : u.mobile }, secure, extra);
  }
  const c = await callBubble<{ userId?: string; name?: string; email?: string; mobile?: string; country?: string; deleted?: boolean }>(env, 'ov_customer_login', { email, name });
  if (!c?.userId) return error(502, "We couldn't log you in. Please try again.", 'login_failed');
  if (c.deleted) return error(403, "This account can't be used. Please use a different email.", 'account_closed');
  const user: User = { id: c.userId, name: c.name || name || email.split('@')[0], email: c.email || email, mobile: c.mobile || (mobile ? `+${mobile}` : undefined), country: c.country || undefined, emailVerified: true };
  return loggedIn(env, user, secure, extra);
}

async function loggedIn(env: Env, user: User, secure: boolean, extra: string[] = []) {
  const profile = { name: user.name, email: user.email, mobile: user.mobile, city: user.country };
  const headers = new Headers();
  for (const c of [...extra, await createSessionCookie(env, user.id, secure, profile), whoCookie(user.name || user.email, secure)]) headers.append('set-cookie', c);
  return json({ user }, { headers });
}

async function mailBooking(env: Env, email: string, name: string | undefined, b: Booking) {
  try {
    await sendMail(env, { email, name }, `Booking confirmed: ${b.id}`, bookingEmail(b, name));
  } catch (e) {
    console.error('booking email', e);
  }
  // Tell the operations team (Admin → Global settings → New booking alert).
  try {
    const list = (await getSettings(env)).global.org.opsEmails || 'bookings@olavoyage.ae';
    for (const to of list.split(/[\s,;]+/).filter(Boolean)) await sendMail(env, { email: to, name: 'Ola Voyage operations' }, `NEW PAID BOOKING ${b.id}: action needed (${b.items[0]?.title ?? ''}, ${b.firstDate})`, opsEmail(b, email));
  } catch (e) {
    console.error('ops booking email', e);
  }
}

// ---------- Sample bookings shared by every copy of the Worker (D1), only in sample mode ----------

const MOCK_TABLE = 'CREATE TABLE IF NOT EXISTS mock_bookings (id TEXT PRIMARY KEY, uid TEXT NOT NULL, data TEXT NOT NULL, at TEXT)';
async function withMockBookings<T>(env: Env, uid: string, run: () => T): Promise<T> {
  const d1 = env.ADMIN_DB;
  if (!d1) return run();
  await d1.prepare(MOCK_TABLE).run();
  const { results } = await d1.prepare('SELECT data FROM mock_bookings WHERE uid = ? ORDER BY at DESC').bind(uid).all<{ data: string }>();
  mock.setUserBookings(uid, results.map((r) => JSON.parse(r.data) as Booking));
  const out = run();
  const list = mock.userBookings(uid);
  if (list.length)
    await d1.batch(list.map((b) => d1.prepare('INSERT INTO mock_bookings (id, uid, data, at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').bind(b.id, uid, JSON.stringify(b), b.createdAt)));
  return out;
}

// ---------- Logged-in ----------

const PRIVATE: Record<string, Handler> = {
  // Google Maps search for the pickup hotel (logged-in guests at checkout only, so the key can't be used by bots).
  place_search: async ({ env, params }) => placeSearch(env, { q: str(params.q), areaId: str(params.areaId), session: str(params.session) }),
  place_resolve: async ({ env, params }) =>
    (await placeResolve(env, { placeId: str(params.placeId), session: str(params.session) })) ?? error(404, "We couldn't find that place on the map.", 'place_not_found'),

  me: async ({ uid, session, request, mock: m }) => {
    const p = session?.p;
    if (!p) return m ? mock.me(uid!) : error(401, 'Please log in to continue.', 'login_required');
    const user: User = { id: uid!, name: p.name, email: p.email, mobile: p.mobile, country: p.city, emailVerified: true };
    return json(user, { headers: { 'set-cookie': whoCookie(p.name || p.email, secureOf(request)) } });
  },

  /** Live packages: a booking request (no payment). ClickUrTrip gets a Package query; staff send the price and a payment link. */
  package_request: async ({ env, params, session }) => {
    const email = session?.p?.email ?? '';
    const r = {
      packageId: str(params.packageId), date: str(params.date), rooms: num(params.rooms, 1), adults: num(params.adults, 2),
      childrenWithBed: num(params.childrenWithBed), childrenNoBed: num(params.childrenNoBed), infants: num(params.infants),
      mobile: str(params.mobile).trim(), note: str(params.note).trim().slice(0, 1000), ...attributionForBubble(params.attribution),
      removed: Array.isArray(params.removed) ? params.removed.map(String).slice(0, 40) : [],
      added: Array.isArray(params.added) ? params.added.map(String).slice(0, 40) : [],
    };
    if (!email) return error(401, 'Please log in to continue.', 'login_required');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date <= new Date().toISOString().slice(0, 10)) return error(400, 'Please pick a start date.', 'bad_date');
    if (!/^\+?[0-9 ]{8,16}$/.test(r.mobile)) return error(400, 'Please enter a mobile number with country code, e.g. +971 50 123 4567.', 'invalid_mobile');
    if (r.adults < 1 || r.rooms < 1 || r.rooms > 6 || r.adults + r.childrenWithBed + r.childrenNoBed > 30) return error(400, 'Please check rooms and guests.', 'bad_guests');
    if (!(await isLivePackage(env, r.packageId))) return { ref: 'PK-DEMO' };
    const list = await livePackages(env);
    if (!list) return error(400, 'Packages cannot be requested online right now. Please chat with us or email info@olavoyage.ae.', 'not_available');
    const res = await packageRequest(env, list, r, { email, name: session?.p?.name ?? '' });
    if ('error' in res) return error(400, res.error!, 'request_failed');
    await saveLead(env, 'package_request', res.ref, email, 0, params.attribution);
    return res;
  },

  booking_create: async ({ env, uid, params, session, mock: m }) => {
    const items = Array.isArray(params.items) ? (params.items as CartItem[]).slice(0, 20) : [];
    const guest = params.guest as GuestDetails | undefined;
    const email = session?.p?.email ?? '';
    if (!items.length) return error(400, 'Your cart is empty.', 'empty_cart');
    if (!guest?.firstName?.trim() || !guest.lastName?.trim()) return error(400, 'Please enter the lead guest’s first and last name.', 'missing_name');
    if (!/^\+?[0-9 ]{8,16}$/.test(guest.mobile ?? '')) return error(400, 'Please enter a mobile number with country code, e.g. +971 50 123 4567.', 'invalid_mobile');
    const coupon = str(params.coupon);
    const pickupData = useMock(env) || !BUBBLE_LIVE.has('pickup_locations') ? mock.pickupLocations() : await livePickupLocations(env);
    if (pickupData.places.length) {
      const bad = checkPickups(pickupData, items, guest.items ?? {});
      if (bad) return error(400, bad, 'pickup_area');
    }
    let booking: Booking;
    if (bookingLive(env)) {
      const a = attributionForBubble(params.attribution);
      const r = await liveBookingCreate(env, { uid: uid!, email, items, guest, coupon, via: str(params.via) === 'link' ? 'link' : 'code', source: a.source, attribution: a.attribution });
      if ('error' in r) return error(400, r.error, 'not_available');
      booking = r;
    } else if (m) {
      const { pre, countries } = await preprice(env, items);
      const r = await withMockBookings(env, uid!, () => mock.bookingCreate(uid!, email, items, guest, coupon, pre, countries));
      if ('error' in r) return error(400, r.error, 'not_available');
      booking = r;
    } else {
      const r = await callBubble<{ booking?: Booking; error?: string; existing?: boolean }>(env, 'ov_booking_create', {
        user_id: uid, email, items: JSON.stringify(items), guest: JSON.stringify(guest), coupon, ...attributionForBubble(params.attribution),
      });
      if (!r?.booking) return error(400, r?.error || "We couldn't create your booking. Please try again.", 'booking_failed');
      booking = r.booking;
    }
    await saveLead(env, 'booking', booking.id, email, booking.total.amount, params.attribution);
    return { booking };
  },

  payment_link_create: async ({ env, uid, params, origin, session, mock: m }) => {
    const id = str(params.bookingId);
    if (bookingLive(env)) {
      const r = await livePaymentLink(env, uid!, id, origin);
      if (!r) return error(404, 'Booking not found.');
      return r.error ? error(502, r.error, 'payment_link_failed') : r;
    }
    if (m) return (await withMockBookings(env, uid!, () => mock.paymentLinkCreate(uid!, id, origin))) ?? error(404, 'Booking not found.');
    const r = await callBubble<{ url?: string; paid?: boolean; error?: string }>(env, 'ov_payment_link_create', {
      booking: id, email: session?.p?.email ?? '',
      success_url: `${origin}/payment/return?booking=${encodeURIComponent(id)}`,
      failure_url: `${origin}/payment/return?booking=${encodeURIComponent(id)}&failed=1`,
      cancel_url: `${origin}/checkout?booking=${encodeURIComponent(id)}`,
    });
    if (r?.paid) return { paid: true };
    if (!r?.url) return error(502, r?.error || "We couldn't open the payment page. Please try again.", 'payment_link_failed');
    return { url: r.url };
  },

  payment_verify: async ({ env, uid, params, session, mock: m }) => {
    const id = str(params.bookingId);
    const email = session?.p?.email ?? '';
    if (bookingLive(env)) {
      const r = await livePaymentVerify(env, id, uid!);
      if (!r) return error(404, 'Booking not found.');
      if (r.first && env.ZEPTOMAIL_TOKEN) await mailBooking(env, r.email, session?.p?.name, r.booking);
      return { paid: r.paid, status: r.booking.status, booking: r.booking };
    }
    if (m) {
      const r = await withMockBookings(env, uid!, () => mock.paymentVerify(uid!, id));
      if (!r) return error(404, 'Booking not found.');
      const b = mock.bookingDetail(uid!, id);
      if (r.first && b && env.ZEPTOMAIL_TOKEN) await mailBooking(env, email, session?.p?.name, b);
      return { paid: r.paid, status: r.status, booking: b };
    }
    const r = await callBubble<{ paid?: boolean; first?: boolean; booking?: Booking }>(env, 'ov_payment_verify', { booking: id, email, source: 'return' });
    if (r?.paid && r.first && r.booking) await mailBooking(env, email, session?.p?.name, r.booking);
    return { paid: !!r?.paid, status: r?.booking?.status ?? 'pending_payment', booking: r?.booking };
  },

  bookings_list: async ({ env, uid, session, mock: m }) =>
    bookingLive(env) ? liveBookingsList(env, uid!) : m ? withMockBookings(env, uid!, () => mock.bookingsList(uid!)) : listOf<Booking>(await callBubble(env, 'ov_bookings_list', { email: session?.p?.email ?? '' }), 'bookings'),

  /** Partner area: the BnB partner whose ClickUrTrip email is the logged-in email. */
  partner_me: async ({ env, session }) => {
    const p = await partnerByEmail(env, session?.p?.email ?? '');
    if (!p) return { partner: null };
    const sales = await listSales(env, p.id);
    return { partner: { name: p.name, code: p.code, url: partnerUrl(p), share: p.share }, sales, totals: totals(sales) };
  },
  partner_share: async ({ env, session, params }) => {
    const p = await partnerByEmail(env, session?.p?.email ?? '');
    if (!p) return error(403, 'This login is not a partner account.', 'not_partner');
    const pct = Math.round(Number(params.share));
    if (!(pct >= 0 && pct <= 100)) return error(400, 'Choose a share between 0% and 100%.', 'invalid_share');
    await callBubble(env, 'ov_partner_set_share', { partner: p.id, share: pct / 100 });
    return { ok: true, share: pct / 100 };
  },

  /** Past booked items the guest can still review. */
  reviews_pending: async (ctx) => {
    const list = await PRIVATE.bookings_list(ctx);
    return isResponse(list) ? [] : reviewable(ctx.env, list as Booking[]);
  },
  review_submit: async (ctx) => {
    const list = await PRIVATE.bookings_list(ctx);
    const p = ctx.session?.p;
    const r = await submitReview(ctx.env, { name: p?.name, email: p?.email, country: p?.city }, isResponse(list) ? [] : (list as Booking[]),
      { itemId: str(ctx.params.itemId), rating: Number(ctx.params.rating), title: str(ctx.params.title), text: str(ctx.params.text) });
    return 'error' in r ? error(400, r.error, 'review_invalid') : r;
  },

  booking_detail: async ({ env, uid, params, session, mock: m }) => {
    const id = str(params.id);
    const b = bookingLive(env) ? await liveBookingDetail(env, uid!, id) : m ? await withMockBookings(env, uid!, () => mock.bookingDetail(uid!, id)) : (await callBubble<{ booking?: Booking }>(env, 'ov_booking_detail', { booking: id, email: session?.p?.email ?? '' }))?.booking;
    return b ?? error(404, "We couldn't find that booking.", 'not_found');
  },

  booking_cancel: async ({ env, uid, params, session, mock: m }) => {
    const id = str(params.id);
    const r = m ? await withMockBookings(env, uid!, () => mock.bookingCancel(uid!, id)) : await callBubble(env, 'ov_booking_cancel', { booking: id, email: session?.p?.email ?? '', item: str(params.itemId) });
    return r ?? error(404, "We couldn't find that booking.", 'not_found');
  },
};

// ---------- Data for server-side SEO (same cached answers as the pages) ----------

// Errors are NOT hidden here: a slow or failing data source must not turn real pages into 404s
// or shrink the sitemap. The SEO layer answers 503 (try again) instead.
const isSample = async (env: Env, part: 'transfer_routes' | 'packages') =>
  part === 'transfer_routes' ? !(await liveTransfers(env)) : !(await livePackages(env));
export const seoData = {
  destinations: (env: Env) => loadDestinations(env),
  activities: (env: Env, city?: string) => loadActivities(env, { city }),
  activity: (env: Env, slug: string) => loadActivity(env, slug),
  /** True while transfers / packages still show sample data: those pages stay out of Google. */
  sample: (env: Env, part: 'transfer_routes' | 'packages') => isSample(env, part),
  routes: (env: Env) => loadRoutes(env),
  packages: (env: Env) => loadPackages(env, {}),
  package: (env: Env, slug: string) => loadPackage(env, slug),
  /** Only real (non-sample) transfers and packages, for the sitemap, home page and llms.txt. */
  liveRoutes: async (env: Env) => ((await isSample(env, 'transfer_routes')) ? [] : loadRoutes(env)),
  livePackages: async (env: Env) => ((await isSample(env, 'packages')) ? [] : loadPackages(env, {})),
};

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const name = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');

  if (name === 'health')
    return json({
      ok: true, version: API_VERSION, mode: useMock(env) ? 'mock' : 'bubble', clickurtrip: (env.BUBBLE_API_BASE ?? '').includes('version-test') ? 'test' : env.BUBBLE_API_BASE ? 'live' : 'none', bubbleEndpoints: [...BUBBLE_LIVE],
      settings: {
        BUBBLE_API_BASE: !!env.BUBBLE_API_BASE, BUBBLE_API_TOKEN: !!env.BUBBLE_API_TOKEN, SESSION_SECRET: !!env.SESSION_SECRET,
        ADMIN_DB: !!env.ADMIN_DB, ZEPTOMAIL_TOKEN: !!env.ZEPTOMAIL_TOKEN, NOMOD_WEBHOOK_KEY: !!env.NOMOD_WEBHOOK_KEY, GOOGLE_MAPS_API_KEY: !!env.GOOGLE_MAPS_API_KEY, OPENAI_API_KEY: !!env.OPENAI_API_KEY, WHATSAPP_LOGIN: waLoginOn(env), WHATSAPP_LOGIN_TESTERS_ONLY: env.WA_LOGIN_TESTERS === '1', USE_MOCK: env.USE_MOCK === '1',
      },
    });

  if (name === 'wa/webhook') return waWebhook(request, env);
  if (name === 'wa/forward') return waForward(request, env);

  const handler = PUBLIC_CACHED[name] ?? PUBLIC[name] ?? PRIVATE[name];
  if (!handler) return error(404, `Unknown endpoint: ${name}`, 'unknown_endpoint');

  const session = await readSession(env, request);
  if (PRIVATE[name] && !session) return error(401, 'Please log in to continue.', 'login_required');

  try {
    const params = await readParams(request);
    const m = useMock(env) || !BUBBLE_LIVE.has(name);
    const result = await handler({ request, env, params, uid: session?.uid ?? null, origin: url.origin, mock: m, session });
    return isResponse(result) ? result : json(result);
  } catch (e) {
    if (e instanceof BubbleError) return error(e.status >= 500 ? 502 : e.status, e.message, 'bubble_error');
    if (e instanceof MailError) return error(502, e.message, `mail_${e.code}`);
    console.error(e);
    return error(500, 'Something went wrong. Please try again.');
  }
}
