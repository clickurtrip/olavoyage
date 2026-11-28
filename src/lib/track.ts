// Marketing tags and events. Tag IDs come from the admin panel (olavoyage.ae/admin → Tracking), written
// into each page by the Worker as window.__OV.track. Nothing loads without an ID.
// Consent (India's DPDP Act, Google Consent Mode v2): Google tags start with consent denied (cookieless
// pings only) and switch on after "Accept"; Meta, Pinterest, Bing and Clarity load only after "Accept".

type TrackConfig = {
  ga4: string; gtm: string; adsId: string; adsPurchaseLabel: string; adsLeadLabel: string; enhanced: boolean;
  metaPixel: string; pinterest: string; clarity: string; bingUet: string;
  consent: { enabled: boolean; text: string };
};
export type Consent = { analytics: boolean; marketing: boolean; at: string };

type W = Window & {
  __OV?: { track?: TrackConfig; heroAlt?: string };
  dataLayer?: unknown[];
  gtag?: (...a: unknown[]) => void;
  fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown; callMethod?: unknown };
  _fbq?: unknown;
  pintrk?: ((...a: unknown[]) => void) & { queue?: unknown[] };
  clarity?: ((...a: unknown[]) => void) & { q?: unknown[] };
  uetq?: unknown[] & { push: (...a: unknown[]) => void };
};
const w = () => window as W;
const CONSENT_KEY = 'ov_consent';

export const trackConfig = (): TrackConfig | null => {
  const t = typeof window !== 'undefined' ? w().__OV?.track : undefined;
  return t && (t.ga4 || t.gtm || t.adsId || t.metaPixel || t.pinterest || t.clarity || t.bingUet) ? t : null;
};

export function readConsent(): Consent | null {
  try {
    return JSON.parse(localStorage.getItem(CONSENT_KEY) ?? 'null') as Consent | null;
  } catch {
    return null;
  }
}

/** Banner needed: tags are set up, consent is switched on, and the visitor hasn't chosen yet. */
export const needsConsent = () => {
  const c = trackConfig();
  return !!c && c.consent.enabled && !readConsent();
};

function script(src: string, id?: string) {
  if (id && document.getElementById(id)) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  if (id) s.id = id;
  document.head.appendChild(s);
}

let started = false;
const loaded = { marketing: false, clarity: false };

function consentState(c: Consent | null, cfg: TrackConfig) {
  // Without a banner (consent switched off by the owner) everything is granted.
  const a = !cfg.consent.enabled || !!c?.analytics;
  const m = !cfg.consent.enabled || !!c?.marketing;
  return {
    analytics_storage: a ? 'granted' : 'denied',
    ad_storage: m ? 'granted' : 'denied',
    ad_user_data: m ? 'granted' : 'denied',
    ad_personalization: m ? 'granted' : 'denied',
  };
}

function loadMarketing(cfg: TrackConfig) {
  if (loaded.marketing) return;
  loaded.marketing = true;
  const win = w();
  if (cfg.metaPixel && !win.fbq) {
    const f = function (...a: unknown[]) {
      (f as unknown as { callMethod?: (...x: unknown[]) => void }).callMethod
        ? (f as unknown as { callMethod: (...x: unknown[]) => void }).callMethod(...a)
        : (f.queue as unknown[]).push(a);
    } as W['fbq'] & object;
    f.queue = [];
    f.loaded = true;
    f.version = '2.0';
    f.push = f;
    win.fbq = f;
    win._fbq = f;
    script('https://connect.facebook.net/en_US/fbevents.js', 'vc-fb');
    win.fbq('init', cfg.metaPixel);
    win.fbq('track', 'PageView');
  }
  if (cfg.pinterest && !win.pintrk) {
    const p = function (...a: unknown[]) {
      (p.queue as unknown[]).push(Array.prototype.slice.call(a));
    } as W['pintrk'] & object;
    p.queue = [];
    win.pintrk = p;
    script('https://s.pinimg.com/ct/core.js', 'vc-pin');
    win.pintrk('load', cfg.pinterest);
    win.pintrk('page');
  }
  if (cfg.bingUet && !win.uetq) {
    win.uetq = [] as unknown as W['uetq'];
    const s = document.createElement('script');
    s.src = 'https://bat.bing.com/bat.js';
    s.async = true;
    s.onload = () => {
      const U = (window as unknown as { UET: new (o: object) => W['uetq'] }).UET;
      const q = w().uetq as unknown[];
      w().uetq = new U({ ti: cfg.bingUet, q, enableAutoSpaTracking: true });
      w().uetq?.push('pageLoad');
    };
    document.head.appendChild(s);
  }
}

function loadClarity(cfg: TrackConfig) {
  if (loaded.clarity || !cfg.clarity) return;
  loaded.clarity = true;
  const win = w();
  win.clarity = win.clarity || (function (...a: unknown[]) {
    ((win.clarity as { q?: unknown[] }).q = (win.clarity as { q?: unknown[] }).q || []).push(a);
  } as W['clarity']);
  script(`https://www.clarity.ms/tag/${cfg.clarity}`, 'vc-clarity');
}

/** Call once when the site loads (not on /admin). */
export function initTracking() {
  const cfg = trackConfig();
  if (!cfg || started) return;
  started = true;
  const win = w();
  win.dataLayer = win.dataLayer || [];
  // gtag must push the real arguments object.
  // eslint-disable-next-line prefer-rest-params
  win.gtag = function () { (win.dataLayer as unknown[]).push(arguments); };
  const c = readConsent();
  win.gtag('consent', 'default', { ...consentState(c, cfg), wait_for_update: 500 });
  if (cfg.gtm) {
    win.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    script(`https://www.googletagmanager.com/gtm.js?id=${cfg.gtm}`, 'vc-gtm');
  }
  const gid = cfg.ga4 || cfg.adsId;
  if (gid) {
    script(`https://www.googletagmanager.com/gtag/js?id=${gid}`, 'vc-gtag');
    win.gtag('js', new Date());
    if (cfg.ga4) win.gtag('config', cfg.ga4, { send_page_view: false });
    if (cfg.adsId) win.gtag('config', cfg.adsId, { allow_enhanced_conversions: cfg.enhanced });
  }
  if (!cfg.consent.enabled || c?.marketing) loadMarketing(cfg);
  if (!cfg.consent.enabled || c?.analytics) loadClarity(cfg);
  // Contact clicks anywhere on the site (email, phone, WhatsApp).
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement | null)?.closest?.('a');
    const href = a?.getAttribute('href') ?? '';
    const kind = href.startsWith('mailto:') ? 'email' : href.startsWith('tel:') ? 'phone' : /wa\.me|whatsapp\.com/.test(href) ? 'whatsapp' : '';
    if (kind) track('contact_click', { method: kind });
  });
}

/** Visitor's choice from the banner. */
export function setConsent(analytics: boolean, marketing: boolean) {
  const c: Consent = { analytics, marketing, at: new Date().toISOString() };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(c));
  } catch {
    /* private mode */
  }
  const cfg = trackConfig();
  if (!cfg) return;
  w().gtag?.('consent', 'update', consentState(c, cfg));
  if (marketing) loadMarketing(cfg);
  if (analytics) loadClarity(cfg);
  window.dispatchEvent(new Event('ov-consent'));
}

/** SPA page view (called on every route change). */
export function pageView(path: string) {
  const cfg = trackConfig();
  if (!cfg) return;
  const win = w();
  if (cfg.ga4) win.gtag?.('event', 'page_view', { page_location: window.location.href, page_path: path, page_title: document.title, send_to: cfg.ga4 });
  if (cfg.gtm) win.dataLayer?.push({ event: 'page_view', page_path: path, page_title: document.title });
  if (loaded.marketing && pageCount++ > 0) {
    win.fbq?.('track', 'PageView');
    win.pintrk?.('page');
  }
}
let pageCount = 0;

/** For Google Ads enhanced conversions (only used with marketing consent). */
export function setUserEmail(email: string) {
  const cfg = trackConfig();
  if (!cfg?.enhanced || !email) return;
  w().gtag?.('set', 'user_data', { email: email.trim().toLowerCase() });
}

type Params = Record<string, unknown> & { value?: number; currency?: string; transaction_id?: string };

const META: Record<string, string> = {
  view_item: 'ViewContent', search: 'Search', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', add_payment_info: 'AddPaymentInfo',
  purchase: 'Purchase', generate_lead: 'Lead', contact_click: 'Contact', login: 'CompleteRegistration',
};
const PIN: Record<string, string> = { view_item: 'pagevisit', search: 'search', add_to_cart: 'addtocart', purchase: 'checkout', generate_lead: 'lead', login: 'signup' };

/** One business event to every tag that is switched on. */
export function track(name: string, params: Params = {}) {
  const cfg = trackConfig();
  if (!cfg) return;
  const win = w();
  const p: Params = { currency: params.value != null ? 'AED' : undefined, ...params };
  // Google Analytics 4 (and any gtag destination).
  if (cfg.ga4) win.gtag?.('event', name, { ...p, send_to: cfg.ga4 });
  if (cfg.gtm) win.dataLayer?.push({ event: name, ...p });
  // Google Ads conversions.
  if (cfg.adsId) {
    if (name === 'purchase' && cfg.adsPurchaseLabel)
      win.gtag?.('event', 'conversion', { send_to: `${cfg.adsId}/${cfg.adsPurchaseLabel}`, value: p.value, currency: 'AED', transaction_id: p.transaction_id });
    if (name === 'generate_lead' && cfg.adsLeadLabel) win.gtag?.('event', 'conversion', { send_to: `${cfg.adsId}/${cfg.adsLeadLabel}` });
  }
  if (loaded.marketing) {
    const m = META[name];
    if (m && win.fbq) {
      win.fbq('track', m, { value: p.value, currency: p.value != null ? 'AED' : undefined, content_name: p.item_name }, p.transaction_id ? { eventID: `ov-${p.transaction_id}` } : undefined);
    } else win.fbq?.('trackCustom', name, p);
    const pin = PIN[name];
    if (pin) win.pintrk?.('track', pin, { value: p.value, currency: p.value != null ? 'AED' : undefined, order_id: p.transaction_id });
    win.uetq?.push('event', name, { revenue_value: p.value, currency: p.value != null ? 'AED' : undefined });
  }
}

/** Purchase only once per application, even if the payment page is reloaded. */
export function trackPurchaseOnce(id: string, value: number, extra: Params = {}) {
  try {
    const done = JSON.parse(localStorage.getItem('ov_tracked') ?? '[]') as string[];
    if (done.includes(id)) return;
    localStorage.setItem('ov_tracked', JSON.stringify([...done.slice(-50), id]));
  } catch {
    /* still send */
  }
  track('purchase', { transaction_id: id, value, ...extra });
}
