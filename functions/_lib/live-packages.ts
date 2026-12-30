// Holiday packages from ClickUrTrip's package builder (Bubble "Tour Package").
// One cached call (ov_package_data) brings every package that is Published and has "OV Online" ticked, with its
// itinerary, hotels and inclusions. The site shows the "from" price; guests send a booking request (no payment),
// which lands in ClickUrTrip as a new Package query ("No Quote"). Staff price it and send a Nomod payment link.
import type { CountryCode, PackageCard, PackageDetail, PackageHotel } from '../../shared/types';
import { callBubble } from './bubble';
import { cached } from './cache';
import type { Env } from './env';
import { snapshot, SNAPSHOT_AGE } from './snapshot';

import { esc, longDate, money, sendMail, shell } from './mailer';
import { packageFromPrice, packageQuote } from './package-pricing';

type RawLine = { svc: string; opt: string; city: string; nights: number; hotel: string; stars: string; meal: string };
type RawPackage = {
  id: string; slug: string; title: string; cover: string; gallery: string[]; cc: string; nights: number; days: number;
  minPax: number; baseAdults: number; from: number; cur: string; validFrom: string; validTill: string;
  tags: string[]; cities: string[]; itinerary: { day: number; title: string; text: string }[]; inc: string[]; exc: string[]; lines: RawLine[];
  /** Filled in by staff in the builder's "Website OlaVoyage" section. */
  web?: { itin: string; inc: string; exc: string; gallery: string[]; ovFrom?: number };
};

/** Staff write the itinerary as "Day 1: Title" then the details, with a blank line between days. */
export function parseItinerary(text: string) {
  const out: { day: number; title: string; text: string; tags: string[] }[] = [];
  for (const block of String(text ?? '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const [head, ...rest] = block.trim().split('\n');
    if (!head) continue;
    const m = /^\s*day\s*(\d+)\s*[:.\-–]?\s*(.*)$/i.exec(head);
    if (m) out.push({ day: Number(m[1]), title: m[2].trim() || `Day ${m[1]}`, text: rest.join('\n').trim(), tags: [] });
    else if (out.length) out[out.length - 1].text = [out[out.length - 1].text, block.trim()].filter(Boolean).join('\n\n');
    else out.push({ day: 1, title: head.trim(), text: rest.join('\n').trim(), tags: [] });
  }
  return out;
}

const url = (v?: string) => {
  const s = String(v ?? '').trim();
  return !s ? '' : s.startsWith('//') ? `https:${s}` : s;
};
const cc = (v?: string): CountryCode => (String(v ?? '').toUpperCase() === 'KE' ? 'KE' : 'AE');
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const lines = (list: string[]) => list.flatMap((t) => String(t ?? '').split(/\n+/)).map((t) => t.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean);
const stars = (v: string) => Number(/(\d)/.exec(v ?? '')?.[1]) || undefined;

function toDetail(r: RawPackage): PackageDetail {
  const main = r.lines.filter((l) => l.opt !== 'yes');
  const hotels: PackageHotel[] = main
    .filter((l) => /hotel/i.test(l.svc) && l.hotel)
    .map((l) => ({ name: l.hotel, city: l.city, stars: stars(l.stars), nights: l.nights, meals: l.meal || 'Room only' }));
  const byCity = new Map<string, number>();
  for (const h of hotels) byCity.set(h.city, (byCity.get(h.city) ?? 0) + h.nights);
  const cities = byCity.size ? [...byCity].map(([name, nights]) => ({ name, nights })) : r.cities.map((name) => ({ name, nights: 0 }));
  const svcs = new Set(main.map((l) => l.svc.toLowerCase()));
  const includes = [
    hotels.length ? `${hotels.reduce((n, h) => n + h.nights, 0) || r.nights} nights hotel` : '',
    svcs.has('transfer') ? 'Transfers' : '',
    svcs.has('activity') || svcs.has('sightseeing') ? 'Sightseeing' : '',
    hotels.some((h) => /breakfast|board|meal/i.test(h.meals)) ? 'Meals' : '',
  ].filter(Boolean);
  const web = r.web ?? { itin: '', inc: '', exc: '', gallery: [] };
  const photos = [...(web.gallery ?? []), ...r.gallery];
  const image = url(r.cover) || url(photos[0]) || (cc(r.cc) === 'KE' ? '/images/demo/city-masai-mara.jpg' : '/images/demo/city-dubai.jpg');
  return {
    id: r.id, slug: slugOf(r.slug || r.title), title: r.title.trim(), image, country: cc(r.cc), nights: r.nights, days: r.days || r.nights + 1,
    cities, includes, fromPrice: { amount: r.from, currency: r.cur || 'AED' }, badge: r.tags[0],
    gallery: [image, ...photos.map(url)].filter((v, i, a) => v && a.indexOf(v) === i),
    overview: '', highlights: [],
    itinerary: web.itin?.trim() ? parseItinerary(web.itin) : r.itinerary.sort((a, b) => a.day - b.day).map((d) => ({ day: d.day, title: d.title, text: d.text, tags: [] })),
    hotels, inclusions: lines(web.inc?.trim() ? [web.inc] : r.inc), exclusions: lines(web.exc?.trim() ? [web.exc] : r.exc),
    policies: [
      'Prices are live from our hotel and tour rates for your dates. Our team re-checks availability before confirming.',
      'You pay only after you accept the confirmed price, by a secure payment link.',
      'Cancellation terms depend on the hotels and are shared with your confirmed price.',
    ],
    validFrom: r.validFrom?.slice(0, 10) || undefined, validTill: r.validTill?.slice(0, 10) || undefined,
    minPax: r.minPax || 1, faqs: [], requestOnly: true,
  };
}

/** Null when ClickUrTrip has no package marked for the website yet (the site keeps its samples, kept out of Google). */
export const packageData = (env: Env): Promise<PackageDetail[] | null> =>
  cached('bubble_package_data', { v: 2 }, () => snapshot(env, 'ov_package_data:v1', SNAPSHOT_AGE.prices, async () => {
    try {
      const r = await callBubble<{ packages?: RawPackage[] }>(env, 'ov_package_data', {});
      const today = new Date().toISOString().slice(0, 10);
      const raw = (r?.packages ?? []).filter((p) => p?.id && p.title && (!p.validTill || p.validTill.slice(0, 10) >= today));
      const list: PackageDetail[] = [];
      for (const p of raw) {
        // Our own "from" price (AED, 2 adults sharing), saved on the package once a day by refreshPackageFromPrices.
        // ClickUrTrip's Starting Rate is only a fallback; neither = "Price on request".
        const d = toDetail(p);
        const ov = Number(p.web?.ovFrom) || 0;
        if (ov > 0) d.fromPrice = { amount: ov, currency: 'AED' };
        else if (!(p.from > 0)) d.fromPrice = { amount: 0, currency: 'AED' };
        list.push(d);
      }
      return list.length ? list : null;
    } catch {
      return null;
    }
  }));

/**
 * Daily job (Worker cron): works out each online package's "from" price with live rates and saves it on the
 * Tour Package in ClickUrTrip (OV From Price AED). Only changed prices are written. Returns what it did.
 */
export async function refreshPackageFromPrices(env: Env): Promise<{ checked: number; updated: number; failed: number }> {
  const r = await callBubble<{ packages?: RawPackage[] }>(env, 'ov_package_data', {});
  const out = { checked: 0, updated: 0, failed: 0 };
  for (const p of r?.packages ?? []) {
    if (!p?.id) continue;
    out.checked += 1;
    try {
      const price = await packageFromPrice(env, p.id);
      if (Math.abs(price - (Number(p.web?.ovFrom) || 0)) < 0.01) continue;
      await callBubble(env, 'ov_package_set_from', { pkg: p.id, amount: price });
      out.updated += 1;
    } catch (e) {
      console.error('package from price', p.id, e);
      out.failed += 1;
    }
  }
  return out;
}

export const toCard = ({ id, slug, title, image, country, nights, days, cities, includes, fromPrice, badge }: PackageDetail): PackageCard =>
  ({ id, slug, title, image, country, nights, days, cities, includes, fromPrice, badge });

// ---------- Booking request ----------

export type PackageRequest = {
  packageId: string; date: string; rooms: number; adults: number; childrenWithBed: number; childrenNoBed: number; infants: number;
  mobile: string; note: string; source?: string; attribution?: string; removed?: string[]; added?: string[];
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export async function packageRequest(env: Env, list: PackageDetail[], r: PackageRequest, who: { email: string; name: string }) {
  const p = list.find((x) => x.id === r.packageId);
  if (!p) return { error: "We couldn't find that package." };
  const children = r.childrenWithBed + r.childrenNoBed;
  const guests = [
    `${r.rooms} room${r.rooms > 1 ? 's' : ''}`, `${r.adults} adult${r.adults > 1 ? 's' : ''}`,
    r.childrenWithBed ? `${r.childrenWithBed} child with bed` : '', r.childrenNoBed ? `${r.childrenNoBed} child no bed` : '',
    r.infants ? `${r.infants} infant${r.infants > 1 ? 's' : ''}` : '',
  ].filter(Boolean).join(', ');
  const end = addDays(r.date, p.nights);
  const q = await packageQuote(env, r).catch(() => null);
  const removed = (q?.options ?? []).filter((o) => !o.optional && !o.chosen).map((o) => o.title);
  const added = (q?.options ?? []).filter((o) => o.optional && o.chosen).map((o) => o.title);
  const priced = q?.available ? `Live website price: ${money(q.total, q.currency)} total (${q.lines.map((l) => `${l.label} ${money(l.amount, q.currency)}`).join('; ')})` : `Price on request${q?.missing?.length ? `: ${q.missing.join(' / ')}` : ''}`;
  const note = [
    `Package request: ${p.title} (${p.nights}N/${p.days}D)`, `Start ${r.date}, end ${end}`, guests,
    priced, removed.length ? `Removed: ${removed.join(', ')}` : '', added.length ? `Added: ${added.join(', ')}` : '',
    r.note ? `Guest note: ${r.note}` : '',
  ].filter(Boolean).join('\n');
  const created = await callBubble<{ quoteId?: string; fileNo?: string }>(env, 'ov_booking_create', {
    email: who.email, guest_name: who.name || who.email, mobile: r.mobile.replace(/\D/g, ''),
    start_date: `${r.date}T00:00:00+05:30`, end_date: `${end}T00:00:00+05:30`,
    adults: r.adults, children, infants: r.infants, note, source: r.source ?? 'olavoyage.ae', attribution: r.attribution ?? '',
    service: 'Package', status: 'No Quote',
  });
  if (!created?.fileNo) return { error: "We couldn't send your request. Please try again, or chat with us." };

  const body = (hi: string) => shell(`<tr><td style="font-size:16px;line-height:1.6;padding-bottom:12px">${hi}</td></tr>
<tr><td style="font-size:15px;line-height:1.7;padding-bottom:16px"><b>${esc(p.title)}</b><br>${esc(longDate(r.date))} – ${esc(longDate(end))}<br>${esc(guests)}${r.note ? `<br>Note: ${esc(r.note)}` : ''}${q?.available ? `<br>Price shown: <b>${esc(money(q.total, q.currency))}</b>` : ''}${removed.length ? `<br>Without: ${esc(removed.join(', '))}` : ''}${added.length ? `<br>Added: ${esc(added.join(', '))}` : ''}<br>Reference: <b>${esc(created.fileNo!)}</b></td></tr>`);
  await sendMail(env, { email: who.email, name: who.name }, `We got your request: ${p.title}`,
    body(`Hi ${esc(who.name || '')},<br>Thank you! Our team is checking hotels for your dates and will email you the confirmed price, usually within a few hours. You pay only after you accept it, by a secure payment link.`),
  ).catch((e) => console.error('package request mail', e));
  await sendMail(env, { email: env.CHAT_ENQUIRY_EMAIL || 'bookings@olavoyage.ae', name: 'Ola Voyage team' }, `Package request ${created.fileNo}: ${p.title}`,
    body(`New package request from ${esc(who.name || '')} (${esc(who.email)}, ${esc(r.mobile)}). Price it in the package query and send the payment link.`),
  ).catch((e) => console.error('package request ops mail', e));
  return { ref: created.fileNo };
}
