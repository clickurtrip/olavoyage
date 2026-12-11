// Admin panel (olavoyage.ae/admin) data shapes, shared by the Worker and the panel UI.
// Stored in Cloudflare D1 (binding ADMIN_DB). Marketing edits these; the website reads them.

export type AdminRole = 'owner' | 'marketing';
export type AdminUser = { email: string; role: AdminRole; name?: string; active: boolean; lastLogin?: string };

export type GlobalSeo = {
  /** Added after page titles that don't already mention it, e.g. " · Ola Voyage". */
  titleSuffix: string;
  homeTitle: string;
  homeDescription: string;
  /** Fallback description for pages without their own. */
  defaultDescription: string;
  /** Preferred address, e.g. https://olavoyage.ae (no trailing slash). */
  canonicalHost: string;
  /** Default for pages without their own setting. */
  defaultIndex: boolean;
  /** Media ids (from uploads) or full https URLs. Empty = built-in default. */
  logo: string;
  favicon: string;
  ogImage: string;
  twitterImage: string;
  twitterHandle: string;
  org: {
    name: string;
    email: string;
    phone: string;
    whatsapp: string;
    openingHours: string;
    /** Social profile URLs (Instagram, Facebook, LinkedIn, YouTube, X…). */
    sameAs: string[];
    description: string;
    foundingYear: string;
    /** Company details printed on invoices, vouchers and emails. */
    legalName: string;
    address: string;
    /** VAT TRN. Empty = invoices are issued without a VAT line. */
    trn: string;
    bookingsEmail: string;
    /** Team emails told about every new paid booking (comma separated). */
    opsEmails: string;
  };
};

export type Tracking = {
  ga4: string;
  gtm: string;
  adsId: string;
  adsPurchaseLabel: string;
  adsLeadLabel: string;
  enhancedConversions: boolean;
  metaPixel: string;
  pinterest: string;
  clarity: string;
  bingUet: string;
  consent: { enabled: boolean; text: string };
};

export type Verification = { google: string; bing: string; pinterest: string; facebook: string; yandex: string };

export type RobotsSettings = {
  /** Extra lines added under "User-agent: *" (validated: Allow/Disallow lines only). */
  extraRules: string[];
  /** AI crawlers: true = allowed. */
  aiBots: Record<string, boolean>;
};

export type SitemapSettings = { includeImages: boolean; excludePaths: string[] };

export type AiSettings = {
  /** Extra text at the top of /llms.txt (who Ola Voyage is). */
  llmsIntro: string;
  enabled: boolean;
};

export type SettingsMap = {
  global: GlobalSeo;
  tracking: Tracking;
  verification: Verification;
  robots: RobotsSettings;
  sitemap: SitemapSettings;
  ai: AiSettings;
};
export type SettingsKey = keyof SettingsMap;

/** Per-page overrides. Empty fields fall back to the automatic value. */
export type PageSeo = {
  title: string;
  description: string;
  /** Not used on Ola Voyage (addresses come from Bubble). */
  slug: string;
  /** Empty = this page. */
  canonical: string;
  focus: string;
  secondary: string[];
  /** 'default' follows the global setting. */
  index: 'default' | 'index' | 'noindex';
  ogImage: string;
  heroAlt: string;
};

export type PageRow = {
  key: string;
  path: string;
  label: string;
  kind: 'static' | 'city' | 'activity' | 'package' | 'route';
  isoCode?: string;
  heroImage?: string;
  /** What Google sees now (override or automatic). */
  title: string;
  description: string;
  indexable: boolean;
  issues: string[];
  edited: boolean;
};

export type RedirectRow = { from: string; to: string; code: 301 | 302 | 410; note: string; hits: number; auto: boolean; createdAt: string; createdBy: string };
export type NotFoundRow = { path: string; hits: number; firstSeen: string; lastSeen: string; referrer: string };
export type HistoryRow = { id: number; at: string; email: string; kind: string; item: string; summary: string; canUndo: boolean };
export type LeadRow = { id: number; at: string; kind: string; ref: string; email: string; value: number; source: string; medium: string; campaign: string; landing: string; device: string; clickId: string };

export const AI_BOTS = ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-User', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'Bytespider'] as const;

export const DEFAULTS: SettingsMap = {
  global: {
    titleSuffix: ' | Ola Voyage',
    homeTitle: 'Ola Voyage | Dubai Tours, Desert Safaris & Kenya Trips',
    homeDescription: 'Book Dubai and Abu Dhabi tours, desert safaris, transfers and Masai Mara safaris direct with Ola Voyage. Instant confirmation, free cancellation on most tours.',
    defaultDescription: 'Tours, transfers and holiday packages in the UAE and Kenya, booked direct with Ola Voyage.',
    canonicalHost: 'https://olavoyage.ae',
    defaultIndex: true,
    logo: '',
    favicon: '',
    ogImage: '',
    twitterImage: '',
    twitterHandle: '',
    org: {
      name: 'Ola Voyage',
      email: 'info@olavoyage.ae',
      phone: '',
      whatsapp: '',
      openingHours: 'Mo-Su 00:00-23:59',
      sameAs: [],
      description: 'Ola Voyage Tourism LLC: tours, transfers and holiday packages in the UAE and Kenya, run by its own teams in Dubai and Nairobi.',
      foundingYear: '',
      legalName: 'Ola Voyage Tourism LLC SOC',
      address: 'Al Murar, Dubai, United Arab Emirates',
      trn: '',
      bookingsEmail: 'bookings@olavoyage.ae',
      opsEmails: 'bookings@olavoyage.ae',
    },
  },
  tracking: {
    ga4: '',
    gtm: '',
    adsId: '',
    adsPurchaseLabel: '',
    adsLeadLabel: '',
    enhancedConversions: false,
    metaPixel: '',
    pinterest: '',
    clarity: '',
    bingUet: '',
    consent: { enabled: true, text: 'We use cookies to measure visits and improve our ads. You can accept or reject them.' },
  },
  verification: { google: '', bing: '', pinterest: '', facebook: '', yandex: '' },
  robots: { extraRules: [], aiBots: Object.fromEntries(AI_BOTS.map((b) => [b, true])) },
  sitemap: { includeImages: true, excludePaths: [] },
  ai: {
    enabled: true,
    llmsIntro:
      'Ola Voyage (olavoyage.ae) is a Dubai tour operator selling tours, attraction tickets, transfers and holiday packages in the UAE and Kenya directly to travellers. Prices include VAT; most tours have free cancellation up to 24 hours before.',
  },
};

export const EMPTY_PAGE: PageSeo = { title: '', description: '', slug: '', canonical: '', focus: '', secondary: [], index: 'default', ogImage: '', heroAlt: '' };

/** ID formats accepted for each tracking tool (IDs only, never code). */
export const ID_PATTERNS: Record<string, RegExp> = {
  ga4: /^G-[A-Z0-9]{4,15}$/,
  gtm: /^GTM-[A-Z0-9]{4,12}$/,
  adsId: /^AW-\d{6,15}$/,
  adsPurchaseLabel: /^[A-Za-z0-9_-]{4,40}$/,
  adsLeadLabel: /^[A-Za-z0-9_-]{4,40}$/,
  metaPixel: /^\d{10,20}$/,
  pinterest: /^\d{8,20}$/,
  clarity: /^[a-z0-9]{6,20}$/,
  bingUet: /^\d{5,15}$/,
};

/** Verification codes: the content value only (letters, digits, - and _). */
export const VERIFY_PATTERN = /^[A-Za-z0-9_\-=.]{6,120}$/;

export const STATIC_PAGES: { path: string; label: string }[] = [
  { path: '/', label: 'Home' },
  { path: '/things-to-do', label: 'All things to do' },
  { path: '/transfers', label: 'Transfers' },
  { path: '/holiday-packages', label: 'Holiday packages' },
  { path: '/about', label: 'About' },
  { path: '/contact', label: 'Help and contact' },
  { path: '/cancellation-policy', label: 'Cancellation policy' },
  { path: '/terms', label: 'Terms of use' },
  { path: '/privacy', label: 'Privacy policy' },
];
