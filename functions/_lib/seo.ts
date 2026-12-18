// Server-side SEO for the single-page site. Every page is the same index.html, so before it is sent we
// write in that page's own title, description, canonical URL, social preview, structured data (JSON-LD)
// and a readable copy of its main content (inside #root; React replaces it when the app starts).
// Also serves /robots.txt, the sitemaps and /llms.txt. Data comes from the same edge-cached answers the pages use.
import { AI_BOTS, type SettingsMap } from '../../shared/admin';
import type { ActivityCard, ActivityDetail, Destination, PackageCard, PackageDetail, TransferRoute } from '../../shared/types';
import type { Env } from './env';
import { seoData } from './router';
import { waLoginOn } from './wa-login';
import { countRedirectHit, log404, publicConfig, type PublicConfig } from './admin/store';

const SITE = 'https://olavoyage.ae';
const OG_DEFAULT = `${SITE}/images/demo/hero-dubai.jpg`;
const LOGO = `${SITE}/images/logo.png`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const money = (m: { amount: number; currency: string }) => `${m.currency} ${Math.round(m.amount).toLocaleString('en')}`;
const abs = (u?: string) => (!u ? '' : u.startsWith('//') ? `https:${u}` : u.startsWith('/') ? `${SITE}${u}` : u);
const ldJson = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const wrap = (inner: string) => `<div style="max-width:1040px;margin:32px auto;padding:0 16px;font-family:Inter,system-ui,sans-serif;color:#1D2320">${inner}</div>`;
const mins = (n: number) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);
const NAME = 'Ola Voyage';
/** Shortens text to max characters at a word boundary. */
const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[,;:.\s]+$/, '')}…`);
const unavailable = () => new Response('Temporarily unavailable, please retry.', { status: 503, headers: { 'retry-after': '300', 'cache-control': 'no-store' } });

type Seo = { title: string; description: string; image?: string; noindex?: boolean; status?: number; jsonld?: unknown[]; body?: string; pageKey?: string };

/** A catalogue page the admin panel can edit and the sitemap lists. */
export type SeoItem = {
  key: string;
  kind: 'city' | 'activity' | 'package' | 'route';
  path: string;
  label: string;
  image?: string;
  defaults: { title: string; description: string };
  priority: string;
};

const PRIVATE = [/^\/cart$/, /^\/checkout(\/|$)/, /^\/payment(\/|$)/, /^\/bookings(\/|$)/, /^\/login$/, /^\/partner$/];

const STATIC: Record<string, { title: string; description: string; h1: string; text: string }> = {
  '/about': { title: 'About Ola Voyage | Dubai tour operator for the UAE and Kenya', description: 'Ola Voyage Tourism LLC runs tours, transfers and holidays in the UAE and Kenya with its own teams in Dubai and Nairobi.', h1: 'About Ola Voyage', text: 'We run tours, transfers and holidays in the UAE and Kenya with our own teams on the ground.' },
  '/contact': { title: 'Help and contact | Ola Voyage', description: 'Questions about a booking? Chat with us or email Ola Voyage any time. Our Dubai and Nairobi teams answer 24/7.', h1: 'Help and contact', text: 'Chat with us or email us any time.' },
  '/cancellation-policy': { title: 'Cancellation and refund policy | Ola Voyage', description: 'Free cancellation up to 24 hours before most tours and 12 hours before transfers. How refunds work for tours, transfers and packages.', h1: 'Cancellation and refund policy', text: 'Free cancellation up to 24 hours before most tours and 12 hours before transfers.' },
  '/terms': { title: 'Terms of use | Ola Voyage', description: 'The terms that apply when you book tours, transfers and packages with Ola Voyage Tourism LLC.', h1: 'Terms of use', text: 'These terms apply when you book with Ola Voyage.' },
  '/privacy': { title: 'Privacy policy | Ola Voyage', description: 'What Ola Voyage collects, why, and who sees it. We use your details only to run your trip.', h1: 'Privacy policy', text: 'We use your details only to run your trip.' },
};

const ADDRESS = { '@type': 'PostalAddress', streetAddress: 'Al Murar', addressLocality: 'Dubai', addressCountry: 'AE', postalCode: '22571' };
const mediaUrl = (v: string) => (!v ? '' : v.startsWith('m_') ? `${SITE}/media/${v}` : v);

function orgLd(cfg: PublicConfig) {
  const o = cfg.settings.global.org;
  return {
    '@context': 'https://schema.org',
    '@type': 'TravelAgency',
    '@id': `${SITE}/#org`,
    name: o.name || NAME,
    legalName: o.legalName || 'Ola Voyage Tourism LLC SOC',
    url: SITE,
    logo: mediaUrl(cfg.settings.global.logo) || LOGO,
    image: OG_DEFAULT,
    ...(o.description ? { description: o.description } : {}),
    ...(o.email ? { email: o.email } : {}),
    ...(o.sameAs.length ? { sameAs: o.sameAs } : {}),
    address: ADDRESS,
    openingHours: o.openingHours || 'Mo-Su 00:00-23:59',
    areaServed: [{ '@type': 'Country', name: 'United Arab Emirates' }, { '@type': 'Country', name: 'Kenya' }],
    currenciesAccepted: 'AED, USD',
    paymentAccepted: 'Credit card, Debit card, Apple Pay, Google Pay',
  };
}

const crumbs = (items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })),
});
const faqLd = (faqs: { q: string; a: string }[]) =>
  faqs.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : [];

// ---------- Automatic titles and descriptions ----------

export function cityDefaults(d: Destination) {
  const top =
    d.country === 'KE' ? 'safaris, game drives and day trips'
    : d.slug === 'abu-dhabi' ? 'Grand Mosque tours, Ferrari World, Yas Island parks and city tours'
    : d.slug === 'dubai' ? 'desert safaris, Burj Khalifa, dhow cruises and theme parks'
    : 'tours, attractions and day trips';
  return {
    title: `Things to Do in ${d.name}: Tours & Tickets`,
    description: `Book ${d.activityCount ? `${d.activityCount} ` : ''}${d.name} tours: ${top}. Instant confirmation, hotel pickup, best prices.`,
  };
}
export function activityDefaults(a: ActivityCard) {
  return {
    title: `${a.name} | From ${money(a.fromPrice)}`,
    description: `Book ${a.name} in ${a.cityName} from ${money(a.fromPrice)}.${a.instant ? ' Instant confirmation.' : ''}${a.hotelPickup ? ' Hotel pickup.' : ''}${a.freeCancellation ? ' Free cancellation.' : ''} Book direct with Ola Voyage.`,
  };
}
export function packageDefaults(p: PackageCard) {
  const where = p.cities.map((c) => c.name).join(' & ');
  return {
    title: `${p.title}: ${p.nights}N/${p.days}D from ${money(p.fromPrice)}`,
    description: `${p.nights} nights in ${where} with ${p.includes.slice(0, 3).join(', ').toLowerCase()}. From ${money(p.fromPrice)} per person, taxes included. Book direct with Ola Voyage.`,
  };
}
const routeName = (r: TransferRoute) =>
  r.mode === 'hourly' ? `${r.from.city} ${r.hours === 5 ? 'half-day' : 'full-day'} car with driver` : `${r.from.name} to ${r.to.name}`;

export function routeDefaults(r: TransferRoute) {
  if (r.mode === 'hourly')
    return {
      title: `${r.from.city} ${r.hours === 5 ? 'Half-Day (5 h)' : 'Full-Day (10 h)'} Car with Driver from ${money(r.fromPrice)}`,
      description: `Hire a private car with driver in ${r.from.city} for ${r.hours} hours: stop wherever you like, fixed price from ${money(r.fromPrice)} per car, taxes included.`,
    };
  return {
    title: `${r.from.name} to ${r.to.name} Transfer from ${money(r.fromPrice)}`,
    description: `Private transfer from ${r.from.name} to ${r.to.name}: about ${mins(r.durationMin)}, fixed price from ${money(r.fromPrice)} per car.${r.from.type === 'airport' ? ' Meet & greet, flight tracking and 60 min free waiting.' : ''}`,
  };
}

/** Automatic title and description of a fixed page. */
export function staticDefaults(path: string, settings: SettingsMap) {
  if (path === '/') return { title: settings.global.homeTitle, description: settings.global.homeDescription || settings.global.defaultDescription };
  if (path === '/things-to-do') return { title: 'Things to Do in Dubai, Abu Dhabi & Kenya | Ola Voyage', description: 'Desert safaris, Burj Khalifa tickets, dhow cruises, theme parks and Masai Mara game drives. Instant confirmation and free cancellation on most tours.' };
  if (path === '/transfers') return { title: 'Transfers in Dubai, Abu Dhabi & Nairobi | Ola Voyage', description: 'Private airport, city and inter-city transfers, and cars with driver by the half or full day, in Dubai, Abu Dhabi and Nairobi. Fixed price per car.' };
  if (path === '/holiday-packages') return { title: 'Dubai & Kenya Holiday Packages | Ola Voyage', description: 'Holiday packages to Dubai, Abu Dhabi and Kenya with hotels, transfers and tours in one price. Masai Mara safaris and Dubai city breaks.' };
  const st = STATIC[path];
  return st ? { title: st.title, description: st.description } : { title: NAME, description: settings.global.defaultDescription };
}

/** Every catalogue page with its automatic SEO (for the admin panel and the sitemap). */
export async function catalogPages(env: Env): Promise<SeoItem[]> {
  // Activities first: destinations are built from the same list, which is then already cached.
  const [acts, pkgs, routes] = await Promise.all([seoData.activities(env), seoData.livePackages(env), seoData.liveRoutes(env)]);
  const dests = await seoData.destinations(env);
  return [
    ...dests.map((d) => ({ key: `city:${d.slug}`, kind: 'city' as const, path: `/things-to-do/${d.slug}`, label: `Things to do in ${d.name}`, image: abs(d.heroImage), defaults: cityDefaults(d), priority: '0.9' })),
    ...acts.map((a) => ({ key: `activity:${a.id}`, kind: 'activity' as const, path: `/things-to-do/${a.citySlug}/${a.slug}`, label: a.name, image: abs(a.image), defaults: activityDefaults(a), priority: a.popular ? '0.9' : '0.8' })),
    ...pkgs.map((p) => ({ key: `package:${p.id}`, kind: 'package' as const, path: `/holiday-packages/${p.slug}`, label: p.title, image: abs(p.image), defaults: packageDefaults(p), priority: '0.8' })),
    ...routes.map((r) => ({ key: `route:${r.slug}`, kind: 'route' as const, path: `/transfers/${r.slug}`, label: routeName(r), image: `${SITE}/images/demo/hero-transfer.jpg`, defaults: routeDefaults(r), priority: '0.8' })),
  ];
}

// ---------- Readable copies of the main content ----------

const activityList = (list: ActivityCard[]) =>
  `<ul>${list.map((a) => `<li><a href="/things-to-do/${esc(a.citySlug)}/${esc(a.slug)}">${esc(a.name)}</a> · ${esc(a.duration)} · from ${esc(money(a.fromPrice))}</li>`).join('')}</ul>`;
const packageList = (list: PackageCard[]) =>
  `<ul>${list.map((p) => `<li><a href="/holiday-packages/${esc(p.slug)}">${esc(p.title)}</a> · ${p.nights}N/${p.days}D · from ${esc(money(p.fromPrice))} per person</li>`).join('')}</ul>`;
const routeList = (list: TransferRoute[]) =>
  `<ul>${list.map((r) => `<li><a href="/transfers/${esc(r.slug)}">${esc(routeName(r))}</a> · ${mins(r.durationMin)} · from ${esc(money(r.fromPrice))} per car</li>`).join('')}</ul>`;
const itemList = (urls: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  itemListElement: urls.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}${path}`, name })),
});

function activityLd(a: ActivityDetail, url: string) {
  const prices = a.options.map((o) => o.adult.amount).filter((n) => n > 0);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: a.name,
    description: a.description.slice(0, 500),
    image: a.gallery.map(abs).slice(0, 6),
    category: a.category,
    brand: { '@type': 'Brand', name: NAME },
    url,
    ...(a.rating && a.reviews ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: a.rating, reviewCount: a.reviews, bestRating: 5 } } : {}),
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: a.fromPrice.currency,
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: a.options.length,
      availability: 'https://schema.org/InStock',
      url,
      seller: { '@id': `${SITE}/#org` },
    },
  };
}

function packageLd(p: PackageDetail, url: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: p.title,
    description: p.overview,
    image: p.gallery.map(abs).slice(0, 6),
    url,
    touristType: 'Holiday',
    provider: { '@id': `${SITE}/#org` },
    itinerary: { '@type': 'ItemList', itemListElement: p.itinerary.map((d, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'TouristAttraction', name: `Day ${d.day}: ${d.title}`, description: d.text } })) },
    offers: { '@type': 'Offer', price: p.fromPrice.amount, priceCurrency: p.fromPrice.currency, availability: 'https://schema.org/InStock', url, ...(p.validTill ? { priceValidUntil: p.validTill } : {}) },
  };
}

function routeLd(r: TransferRoute, url: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TaxiService',
    name: routeName(r),
    serviceType: r.mode === 'airport' ? 'Private airport transfer' : r.mode === 'hourly' ? 'Car with driver by the hour' : r.mode === 'intercity' ? 'Private inter-city transfer' : 'Private city transfer',
    provider: { '@id': `${SITE}/#org` },
    areaServed: r.from.city,
    url,
    offers: { '@type': 'Offer', price: r.fromPrice.amount, priceCurrency: r.fromPrice.currency, availability: 'https://schema.org/InStock', url },
  };
}

async function seoFor(path: string, env: Env, cfg: PublicConfig): Promise<Seo> {
  if (PRIVATE.some((r) => r.test(path)) || path === '/admin' || path.startsWith('/admin/')) return { title: NAME, description: NAME, noindex: true };
  const s = cfg.settings;

  if (path === '/') {
    // Activities first: destinations are built from the same list, which is then already cached.
  const [acts, pkgs, routes] = await Promise.all([seoData.activities(env), seoData.livePackages(env), seoData.liveRoutes(env)]);
  const dests = await seoData.destinations(env);
    return {
      ...staticDefaults('/', s),
      pageKey: '/',
      jsonld: [orgLd(cfg), { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${SITE}/#site`, name: s.global.org.name || NAME, url: SITE, publisher: { '@id': `${SITE}/#org` }, potentialAction: { '@type': 'SearchAction', target: `${SITE}/things-to-do?q={search_term_string}`, 'query-input': 'required name=search_term_string' } }],
      body: wrap(
        `<h1>Dubai, Abu Dhabi and Kenya. Booked direct.</h1><p>Tours, desert safaris, transfers and holiday packages from the team that runs them. Instant confirmation, no hidden fees.</p>` +
          `<h2>Destinations</h2><ul>${dests.map((d) => `<li><a href="/things-to-do/${esc(d.slug)}">Things to do in ${esc(d.name)}</a></li>`).join('')}</ul>` +
          `<h2>Best sellers</h2>${activityList((acts.some((a) => a.popular) ? acts.filter((a) => a.popular) : acts).slice(0, 12))}` +
          (routes.length ? `<h2>Transfers</h2>${routeList(routes)}` : '') + (pkgs.length ? `<h2>Holiday packages</h2>${packageList(pkgs)}` : ''),
      ),
    };
  }

  if (path === '/things-to-do') {
    const acts = await seoData.activities(env);
    return { ...staticDefaults(path, s), pageKey: path, jsonld: [crumbs([['Home', '/'], ['Things to do', path]]), itemList(acts.map((a) => [a.name, `/things-to-do/${a.citySlug}/${a.slug}`]))], body: wrap(`<h1>Things to do</h1>${activityList(acts)}`) };
  }

  let m = /^\/things-to-do\/([a-z0-9-]+)$/.exec(path);
  if (m) {
    const dests = await seoData.destinations(env);
    const d = dests.find((x) => x.slug === m![1]);
    if (!d) return notFound();
    const acts = await seoData.activities(env, d.slug);
    const def = cityDefaults({ ...d, activityCount: acts.length });
    return {
      ...def, pageKey: `city:${d.slug}`, image: abs(d.heroImage),
      jsonld: [crumbs([['Home', '/'], ['Things to do', '/things-to-do'], [d.name, path]]), itemList(acts.map((a) => [a.name, `/things-to-do/${a.citySlug}/${a.slug}`]))],
      body: wrap(`<nav><a href="/">Home</a> › <a href="/things-to-do">Things to do</a> › ${esc(d.name)}</nav><h1>Things to do in ${esc(d.name)}</h1>${d.tagline ? `<p>${esc(d.tagline)}</p>` : ''}${activityList(acts)}`),
    };
  }

  m = /^\/things-to-do\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(path);
  if (m) {
    const a = await seoData.activity(env, m[2]);
    if (!a || a.citySlug !== m[1]) return notFound();
    const url = `${SITE}${path}`;
    const opts = a.options.map((o) => `<li><strong>${esc(o.name)}</strong>: ${esc(money(o.adult))}${o.perVehicle ? ' per vehicle' : ' per adult'}${o.features.length ? ` · ${esc(o.features.join(', '))}` : ''}</li>`).join('');
    return {
      ...activityDefaults(a), pageKey: `activity:${a.id}`, image: abs(a.image),
      jsonld: [crumbs([['Home', '/'], ['Things to do', '/things-to-do'], [a.cityName, `/things-to-do/${a.citySlug}`], [a.name, path]]), activityLd(a, url), ...faqLd(a.faqs)],
      body: wrap(
        `<nav><a href="/">Home</a> › <a href="/things-to-do/${esc(a.citySlug)}">${esc(a.cityName)}</a> › ${esc(a.name)}</nav><h1>${esc(a.name)}</h1><p>${esc(a.description)}</p>` +
          `<h2>Options and prices</h2><ul>${opts}</ul><h2>Included</h2><ul>${a.inclusions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><h2>Cancellation</h2><p>${esc(a.cancellation)}</p>` +
          (a.faqs.length ? `<h2>Questions</h2>${a.faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}` : ''),
      ),
    };
  }

  if (path === '/transfers') {
    const routes = await seoData.routes(env);
    return { ...staticDefaults(path, s), noindex: await seoData.sample(env, 'transfer_routes'), pageKey: path, image: `${SITE}/images/demo/hero-transfer.jpg`, jsonld: [crumbs([['Home', '/'], ['Transfers', path]]), itemList(routes.map((r) => [routeName(r), `/transfers/${r.slug}`]))], body: wrap(`<h1>Transfers in Dubai, Abu Dhabi and Nairobi</h1><p>Airport, city and inter-city transfers, and cars with driver by the half or full day. Fixed prices per car.</p>${routeList(routes)}`) };
  }

  m = /^\/transfers\/([a-z0-9-]+)$/.exec(path);
  if (m) {
    const routes = await seoData.routes(env);
    const r = routes.find((x) => x.slug === m![1]);
    if (!r) return notFound();
    return {
      ...routeDefaults(r), noindex: await seoData.sample(env, 'transfer_routes'), pageKey: `route:${r.slug}`, image: `${SITE}/images/demo/hero-transfer.jpg`,
      jsonld: [crumbs([['Home', '/'], ['Transfers', '/transfers'], [routeName(r), path]]), routeLd(r, `${SITE}${path}`)],
      body: wrap(`<nav><a href="/">Home</a> › <a href="/transfers">Transfers</a></nav><h1>${esc(routeName(r))}</h1><p>${r.mode === 'hourly' ? `${r.hours} hours with your own driver` : `About ${mins(r.durationMin)}${r.distanceKm ? `, ${r.distanceKm} km` : ''}`}. Fixed price from ${esc(money(r.fromPrice))} per car, taxes${r.mode === 'hourly' ? '' : ' and tolls'} included.</p>`),
    };
  }

  if (path === '/holiday-packages') {
    const pkgs = await seoData.packages(env);
    return { ...staticDefaults(path, s), noindex: await seoData.sample(env, 'packages'), pageKey: path, jsonld: [crumbs([['Home', '/'], ['Holiday packages', path]]), itemList(pkgs.map((p) => [p.title, `/holiday-packages/${p.slug}`]))], body: wrap(`<h1>Holiday packages</h1>${packageList(pkgs)}`) };
  }

  m = /^\/holiday-packages\/([a-z0-9-]+)$/.exec(path);
  if (m) {
    const p = await seoData.package(env, m[1]);
    if (!p) return notFound();
    return {
      ...packageDefaults(p), noindex: await seoData.sample(env, 'packages'), pageKey: `package:${p.id}`, image: abs(p.image),
      jsonld: [crumbs([['Home', '/'], ['Holiday packages', '/holiday-packages'], [p.title, path]]), packageLd(p, `${SITE}${path}`), ...faqLd(p.faqs)],
      body: wrap(
        `<nav><a href="/">Home</a> › <a href="/holiday-packages">Holiday packages</a></nav><h1>${esc(p.title)}</h1><p>${esc(p.overview)}</p><h2>Itinerary</h2>` +
          p.itinerary.map((d) => `<h3>Day ${d.day}: ${esc(d.title)}</h3><p>${esc(d.text)}</p>`).join('') +
          `<h2>Included</h2><ul>${p.inclusions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`,
      ),
    };
  }

  const st = STATIC[path];
  if (st) return { title: st.title, description: st.description, pageKey: path, body: wrap(`<h1>${esc(st.h1)}</h1><p>${esc(st.text)}</p>`) };
  return notFound();
}

const notFound = (): Seo => ({ title: `Page not found | ${NAME}`, description: 'We could not find that page.', noindex: true, status: 404 });

/** What the browser needs for tracking (IDs only) and the consent banner. Read by src/lib/track.ts. */
function trackingConfig(cfg: PublicConfig) {
  const t = cfg.settings.tracking;
  return {
    ga4: t.ga4, gtm: t.gtm, adsId: t.adsId, adsPurchaseLabel: t.adsPurchaseLabel, adsLeadLabel: t.adsLeadLabel,
    enhanced: t.enhancedConversions, metaPixel: t.metaPixel, pinterest: t.pinterest, clarity: t.clarity, bingUet: t.bingUet,
    consent: t.consent,
  };
}

const robotsMeta = (index: boolean) => (index ? 'index, follow, max-image-preview:large' : 'noindex, nofollow');

/** Rewrites the app's index.html for one page: SEO from the admin panel (or automatic), tracking config, verification tags. */
export async function withSeo(request: Request, env: Env, page: Response): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const cfg = await publicConfig(env);
  const g = cfg.settings.global;
  let seo: Seo;
  try {
    seo = await seoFor(path, env, cfg);
  } catch (e) {
    // Data source slow or down: tell search engines to come back, never "not found".
    console.error('seo data', path, e);
    const h = new Headers(page.headers);
    h.set('retry-after', '300');
    h.set('cache-control', 'no-store');
    return new Response(page.body, { status: 503, headers: h });
  }
  if (seo.status === 404 && !path.startsWith('/admin')) await log404(env, path, request.headers.get('referer') ?? '');

  const o = seo.pageKey ? cfg.pages[seo.pageKey] : undefined;
  let title = o?.title || seo.title;
  if (!title.toLowerCase().includes((g.org.name || NAME).toLowerCase()) && g.titleSuffix && (title + g.titleSuffix).length <= 60) title += g.titleSuffix;
  const description = clip(o?.description || seo.description || g.defaultDescription, 160);
  // Only the real domain is indexed (the workers.dev preview never competes with olavoyage.ae).
  const indexable = url.hostname === 'olavoyage.ae' && !seo.noindex && !seo.status && (o?.index === 'noindex' ? false : o?.index === 'index' ? true : g.defaultIndex);
  const canonical = o?.canonical || `${SITE}${path === '/' ? '/' : path}`;
  const ogImage = mediaUrl(o?.ogImage ?? '') || seo.image || mediaUrl(g.ogImage) || OG_DEFAULT;
  const twImage = mediaUrl(o?.ogImage ?? '') || seo.image || mediaUrl(g.twitterImage) || mediaUrl(g.ogImage) || OG_DEFAULT;
  const v = cfg.settings.verification;
  const favicon = mediaUrl(g.favicon);
  const alt = o?.heroAlt || '';

  const head = [
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<link rel="alternate" hreflang="en" href="${esc(canonical)}">`,
    `<link rel="alternate" hreflang="x-default" href="${esc(canonical)}">`,
    `<meta name="robots" content="${robotsMeta(indexable)}">`,
    `<meta property="og:site_name" content="${esc(g.org.name || NAME)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:locale" content="en_AE">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:image" content="${esc(ogImage)}">`,
    alt ? `<meta property="og:image:alt" content="${esc(alt)}">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
    g.twitterHandle ? `<meta name="twitter:site" content="${esc(g.twitterHandle)}">` : '',
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(twImage)}">`,
    v.google ? `<meta name="google-site-verification" content="${esc(v.google)}">` : '',
    v.bing ? `<meta name="msvalidate.01" content="${esc(v.bing)}">` : '',
    v.pinterest ? `<meta name="p:domain_verify" content="${esc(v.pinterest)}">` : '',
    v.facebook ? `<meta name="facebook-domain-verification" content="${esc(v.facebook)}">` : '',
    v.yandex ? `<meta name="yandex-verification" content="${esc(v.yandex)}">` : '',
    `<script>window.__OV=${JSON.stringify({ track: trackingConfig(cfg), heroAlt: alt, waLogin: waLoginOn(env) && env.WA_LOGIN_TESTERS !== '1', waTesters: waLoginOn(env) && env.WA_LOGIN_TESTERS === '1', company: { name: g.org.name, legalName: g.org.legalName, address: g.org.address, trn: g.org.trn, email: g.org.email, bookingsEmail: g.org.bookingsEmail, social: g.org.sameAs } }).replace(/</g, '\\u003c')}</script>`,
    ...(seo.jsonld ?? []).map(ldJson),
  ].join('');

  let rw = new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(title) })
    .on('meta[name="description"]', { element: (el) => void el.setAttribute('content', description) })
    .on('head', { element: (el) => void el.append(head, { html: true }) })
    .on('div#root', { element: (el) => void (seo.body && el.setInnerContent(seo.body, { html: true })) });
  if (favicon) rw = rw.on('link[rel="icon"]', { element: (el) => void el.setAttribute('href', favicon) }).on('link[rel="apple-touch-icon"]', { element: (el) => void el.setAttribute('href', favicon) });
  const rewritten = rw.transform(page);
  const headers = new Headers(rewritten.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'public, max-age=0, s-maxage=300');
  if (!indexable) headers.set('x-robots-tag', 'noindex, nofollow');
  return new Response(rewritten.body, { status: seo.status ?? page.status, headers });
}

/** Admin redirects (301/302) and removed pages (410). Runs before the page is built. */
export async function redirectFor(env: Env, request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (url.pathname !== path && url.pathname !== '/' && !path.startsWith('/api')) return Response.redirect(`${SITE}${path}${url.search}`, 301);
  const cfg = await publicConfig(env);
  const r = cfg.redirects[path];
  if (!r) return null;
  await countRedirectHit(env, path);
  if (r.code === 410)
    return new Response('<!doctype html><title>Gone | Ola Voyage</title><meta name="robots" content="noindex"><p>This page has been removed. <a href="/">Go to Ola Voyage</a></p>', {
      status: 410,
      headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex' },
    });
  const to = r.to.startsWith('/') ? `${SITE}${r.to}` : r.to;
  return new Response(null, { status: r.code === 302 ? 302 : 301, headers: { location: to + (r.to.includes('?') ? '' : url.search), 'cache-control': 'public, max-age=300' } });
}

const text = (body: string, type = 'text/plain') => new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'public, max-age=600' } });

export async function robotsTxt(env: Env): Promise<Response> {
  const cfg = await publicConfig(env);
  const r = cfg.settings.robots;
  const lines = ['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /admin', 'Disallow: /cart', 'Disallow: /checkout', 'Disallow: /payment/', 'Disallow: /bookings', 'Disallow: /login', ...r.extraRules, ''];
  for (const b of AI_BOTS.filter((x) => r.aiBots[x] === false)) lines.push(`User-agent: ${b}`, 'Disallow: /', '');
  lines.push(`Sitemap: ${SITE}/sitemap.xml`, '');
  return text(lines.join('\n'));
}

async function sitemapPages(env: Env, cfg: PublicConfig) {
  const g = cfg.settings.global;
  const excluded = new Set(cfg.settings.sitemap.excludePaths);
  const idx = (key: string) => {
    const o = cfg.pages[key];
    return o?.index === 'noindex' ? false : o?.index === 'index' ? true : g.defaultIndex;
  };
  const statics = [
    { key: '/', priority: '1.0', freq: 'daily' },
    ...['/things-to-do', '/transfers', '/holiday-packages'].map((p) => ({ key: p, priority: '0.9', freq: 'daily' })),
    ...['/about', '/contact', '/cancellation-policy', '/terms', '/privacy'].map((p) => ({ key: p, priority: '0.3', freq: 'monthly' })),
  ].map((p) => ({ ...p, path: p.key, loc: `${SITE}${p.key === '/' ? '/' : p.key}`, image: '', alt: '' }));
  const items = (await catalogPages(env)).map((i) => ({ key: i.key, path: i.path, loc: `${SITE}${i.path}`, priority: i.priority, freq: 'daily', image: i.image ?? '', alt: cfg.pages[i.key]?.heroAlt || i.label }));
  return [...statics, ...items].filter((p) => idx(p.key) && !excluded.has(p.path) && !cfg.pages[p.key]?.canonical);
}

export async function sitemapXml(request: Request, env: Env): Promise<Response> {
  const cfg = await publicConfig(env);
  const today = new Date().toISOString().slice(0, 10);
  const maps = ['sitemap-pages.xml', ...(cfg.settings.sitemap.includeImages ? ['sitemap-images.xml'] : [])];
  void request;
  return text(`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps.map((m) => `  <sitemap><loc>${SITE}/${m}</loc><lastmod>${today}</lastmod></sitemap>`).join('\n')}\n</sitemapindex>\n`, 'application/xml');
}

export async function sitemapPagesXml(request: Request, env: Env): Promise<Response> {
  void request;
  const cfg = await publicConfig(env);
  let pages: Awaited<ReturnType<typeof sitemapPages>>;
  try {
    pages = await sitemapPages(env, cfg);
  } catch {
    return unavailable();
  }
  const today = new Date().toISOString().slice(0, 10);
  return text(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
      .map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.priority}</priority></url>`)
      .join('\n')}\n</urlset>\n`,
    'application/xml',
  );
}

export async function sitemapImagesXml(request: Request, env: Env): Promise<Response> {
  void request;
  const cfg = await publicConfig(env);
  let pages: Awaited<ReturnType<typeof sitemapPages>>;
  try {
    pages = (await sitemapPages(env, cfg)).filter((p) => p.image);
  } catch {
    return unavailable();
  }
  return text(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${pages
      .map((u) => `  <url><loc>${esc(u.loc)}</loc><image:image><image:loc>${esc(u.image)}</image:loc><image:title>${esc(u.alt)}</image:title></image:image></url>`)
      .join('\n')}\n</urlset>\n`,
    'application/xml',
  );
}

/** /llms.txt: a plain summary for AI assistants (what Ola Voyage sells, prices, key pages). */
export async function llmsTxt(request: Request, env: Env): Promise<Response> {
  void request;
  const cfg = await publicConfig(env);
  if (!cfg.settings.ai.enabled) return new Response('Not found', { status: 404 });
  let acts: ActivityCard[], pkgs: PackageCard[], routes: TransferRoute[];
  try {
    [acts, pkgs, routes] = await Promise.all([seoData.activities(env), seoData.livePackages(env), seoData.liveRoutes(env)]);
  } catch {
    return unavailable();
  }
  const g = cfg.settings.global;
  const body = [
    `# ${g.org.name || NAME}`,
    '',
    `> ${cfg.settings.ai.llmsIntro.replace(/\n+/g, ' ')}`,
    '',
    '## Key facts',
    `- Company: ${g.org.legalName || 'Ola Voyage Tourism LLC SOC'}, ${g.org.address || 'Al Murar, Dubai, United Arab Emirates'}.`,
    '- Sells: tours and attraction tickets, private transfers (airport, city, inter-city, car with driver by the half or full day) and holiday packages in the UAE and Kenya.',
    '- Prices include VAT. Payment by card, Apple Pay or Google Pay.',
    '- Cancellation: free up to 24 hours before most tours and 12 hours before transfers.',
    `- Support: ${g.org.email || 'info@olavoyage.ae'}, 24/7.`,
    '',
    '## Tours and tickets',
    ...acts.map((a) => `- [${a.name}](${SITE}/things-to-do/${a.citySlug}/${a.slug}): ${[a.cityName, a.duration].filter(Boolean).join(', ')}, from ${money(a.fromPrice)}`),
    ...(routes.length ? ['', '## Transfers'] : []),
    ...routes.map((r) => `- [${routeName(r)}](${SITE}/transfers/${r.slug}): ${r.mode === 'hourly' ? `${r.hours} hours` : `about ${mins(r.durationMin)}`}, from ${money(r.fromPrice)} per car`),
    ...(pkgs.length ? ['', '## Holiday packages'] : []),
    ...pkgs.map((p) => `- [${p.title}](${SITE}/holiday-packages/${p.slug}): ${p.nights} nights, from ${money(p.fromPrice)} per person`),
    '',
    '## Pages',
    `- [Cancellation policy](${SITE}/cancellation-policy)`,
    `- [About](${SITE}/about)`,
    `- [Help and contact](${SITE}/contact)`,
    '',
  ].join('\n');
  return text(body, 'text/markdown');
}
