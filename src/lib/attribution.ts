// Where a visitor came from (UTM tags, ad click ids, landing page, referrer, device), kept in this browser
// for 90 days as a first touch and a last touch. Sent with a new application and with a chat hand-over,
// and shown in the admin panel's Leads report. Stays on Ola Voyage's own servers (not shared with ad tools).

const KEY = 'ov_attr';
const DAYS = 90;
const PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
  'gclid', 'gbraid', 'wbraid', 'gad_source', 'gad_campaignid', 'fbclid', 'msclkid', 'ttclid', 'li_fat_id',
  'campaignid', 'adgroupid', 'adid', 'creative', 'keyword', 'matchtype', 'placement', 'network',
] as const;

export type Touch = Partial<Record<(typeof PARAMS)[number], string>> & {
  landing: string;
  referrer: string;
  ts: string;
  device: 'mobile' | 'tablet' | 'desktop';
  source?: string;
  medium?: string;
};
type Stored = { first?: Touch; last?: Touch; exp: number };

function device(): Touch['device'] {
  const ua = navigator.userAgent;
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return 'tablet';
  if (/Mobi|iPhone|Android/i.test(ua)) return 'mobile';
  return 'desktop';
}

function read(): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
    return s && s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

/** Call once when the site loads. */
export function captureAttribution() {
  try {
    const url = new URL(window.location.href);
    const touch: Touch = { landing: (url.pathname + url.search).slice(0, 300), referrer: '', ts: new Date().toISOString(), device: device() };
    let tagged = false;
    for (const p of PARAMS) {
      const v = url.searchParams.get(p);
      if (v) {
        touch[p] = v.slice(0, 200);
        tagged = true;
      }
    }
    const ref = document.referrer;
    let external = false;
    if (ref) {
      try {
        const h = new URL(ref).hostname;
        external = h !== url.hostname && !h.endsWith('olavoyage.ae') && !/nomod|zoho|stripe|checkout/i.test(h);
        if (external) touch.referrer = ref.slice(0, 300);
      } catch {
        /* ignore */
      }
    }
    // Simple source/medium when there are no UTM tags.
    if (!touch.utm_source) {
      if (touch.gclid || touch.gbraid || touch.wbraid) Object.assign(touch, { source: 'google', medium: 'cpc' });
      else if (touch.fbclid) Object.assign(touch, { source: 'facebook', medium: 'paid_social' });
      else if (touch.msclkid) Object.assign(touch, { source: 'bing', medium: 'cpc' });
      else if (external) {
        const h = new URL(ref).hostname.replace(/^www\./, '');
        const organic = /(^|\.)google\.|bing\.com|duckduckgo|yahoo\.|yandex|ecosia|perplexity|chatgpt|openai/i.test(h);
        Object.assign(touch, { source: h, medium: organic ? 'organic' : 'referral' });
      }
    }
    if (!tagged && !external) {
      if (!read()) localStorage.setItem(KEY, JSON.stringify({ first: { ...touch, source: 'direct', medium: '(none)' }, last: { ...touch, source: 'direct', medium: '(none)' }, exp: Date.now() + DAYS * 864e5 }));
      return;
    }
    const old = read();
    localStorage.setItem(KEY, JSON.stringify({ first: old?.first ?? touch, last: touch, exp: Date.now() + DAYS * 864e5 } satisfies Stored));
  } catch {
    /* private mode: no attribution */
  }
}

/** First and last touch for this visitor (empty object when unknown). */
export function getAttribution(): { first?: Touch; last?: Touch } {
  const s = read();
  return s ? { first: s.first, last: s.last } : {};
}
