// /api/admin/* : the admin panel's API. Separate login from customers (approved emails, code by email),
// owner and marketing roles, every change written to history so it can be undone.
import {
  AI_BOTS,
  DEFAULTS,
  EMPTY_PAGE,
  ID_PATTERNS,
  STATIC_PAGES,
  VERIFY_PATTERN,
  type AdminRole,
  type PageRow,
  type PageSeo,
  type SettingsKey,
  type SettingsMap,
} from '../../../shared/admin';
import type { Env } from '../env';
import { error, json, readParams } from '../http';
import { sendMail } from '../mailer';
import { canSend, clearChallengeCookie, createChallenge, verifyChallenge } from '../otp';
import { b64url, fromB64url, readCookie, sign, verifySig } from '../session';
import { adminReviews, adminReviewSave } from '../product-reviews';
import { listSales, markPaidOut, totals } from '../partners';
import { addHistory, db, dropSnapshot, ensureSchema, getPageOverrides, getSettings } from './store';
import { staticDefaults, type SeoItem } from '../seo';

const COOKIE = 'ov_admin';
const MAX_AGE = 12 * 60 * 60;
const enc = new TextEncoder();
type AdminSession = { e: string; r: AdminRole; x: number };
type Ctx = { env: Env; request: Request; params: Record<string, unknown>; me: AdminSession; items: () => Promise<SeoItem[]> };

const str = (v: unknown, max = 500) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);
const now = () => new Date().toISOString();

async function readAdmin(env: Env, request: Request): Promise<AdminSession | null> {
  const raw = readCookie(request, COOKIE);
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig || !(await verifySig(env, `admin|${payload}`, sig))) return null;
  try {
    const s = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as AdminSession;
    if (s.x < Date.now() / 1000) return null;
    // The user must still be active (removing a user ends their session).
    const row = await db(env).prepare('SELECT role, active FROM admin_users WHERE email = ?').bind(s.e).first<{ role: AdminRole; active: number }>();
    return row && row.active ? { ...s, r: row.role } : null;
  } catch {
    return null;
  }
}

async function adminCookie(env: Env, email: string, role: AdminRole, secure: boolean) {
  const payload = b64url(enc.encode(JSON.stringify({ e: email, r: role, x: Math.floor(Date.now() / 1000) + MAX_AGE } satisfies AdminSession)));
  const sig = await sign(env, `admin|${payload}`);
  return `${COOKIE}=${payload}.${sig}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`;
}

const codeEmail = (code: string) => `<!doctype html><html><body style="margin:0;background:#FAF7F2;font-family:Inter,Arial,sans-serif;color:#17201C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:460px;background:#fff;border-radius:16px;padding:28px">
<tr><td style="font-size:20px;font-weight:800;padding-bottom:8px">Ola Voyage admin</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#3F4843">Your sign-in code:</td></tr>
<tr><td style="font-size:34px;font-weight:800;letter-spacing:8px;padding:10px 0 16px">${code}</td></tr>
<tr><td style="font-size:13px;line-height:1.6;color:#59625D">It works for 10 minutes. If you didn't try to sign in, ignore this email.</td></tr>
</table></td></tr></table></body></html>`;

// ---------- Validation ----------

const isUrl = (s: string) => /^https:\/\/[^\s<>"']{3,500}$/.test(s);
const isMedia = (s: string) => /^m_[a-z0-9]{10,40}$/.test(s);
const imageRef = (s: string, field: string) => {
  if (s && !isUrl(s) && !isMedia(s)) throw new Error(`${field}: use an uploaded image or a full https:// address.`);
  return s;
};

function validateSettings<K extends SettingsKey>(key: K, v: unknown): SettingsMap[K] {
  const base = DEFAULTS[key];
  const val = { ...(base as object), ...(v as object) } as Record<string, unknown>;
  if (key === 'global') {
    const g = val as unknown as SettingsMap['global'];
    g.titleSuffix = str(g.titleSuffix, 40);
    g.homeTitle = str(g.homeTitle, 120) || DEFAULTS.global.homeTitle;
    g.homeDescription = str(g.homeDescription, 320);
    g.defaultDescription = str(g.defaultDescription, 320);
    g.canonicalHost = str(g.canonicalHost, 80).replace(/\/+$/, '') || DEFAULTS.global.canonicalHost;
    if (!/^https:\/\/[a-z0-9.-]+$/.test(g.canonicalHost)) throw new Error('Preferred address must look like https://olavoyage.ae');
    g.defaultIndex = !!g.defaultIndex;
    for (const f of ['logo', 'favicon', 'ogImage', 'twitterImage'] as const) g[f] = imageRef(str(g[f], 500), f);
    g.twitterHandle = str(g.twitterHandle, 30).replace(/^@?/, g.twitterHandle ? '@' : '');
    const o = { ...DEFAULTS.global.org, ...(g.org ?? {}) };
    g.org = {
      name: str(o.name, 80) || 'Ola Voyage',
      email: str(o.email, 120),
      phone: str(o.phone, 30),
      whatsapp: str(o.whatsapp, 30),
      openingHours: str(o.openingHours, 60),
      description: str(o.description, 500),
      foundingYear: str(o.foundingYear, 4),
      sameAs: (Array.isArray(o.sameAs) ? o.sameAs : []).map((u) => str(u, 300)).filter(Boolean).slice(0, 12),
      legalName: str(o.legalName, 120) || DEFAULTS.global.org.legalName,
      address: str(o.address, 200) || DEFAULTS.global.org.address,
      trn: str(o.trn, 20).replace(/\s+/g, ''),
      bookingsEmail: str(o.bookingsEmail, 120) || DEFAULTS.global.org.bookingsEmail,
      opsEmails: str(o.opsEmails, 400).split(/[\s,;]+/).filter(Boolean).join(', '),
    };
    for (const e of g.org.opsEmails.split(', ').filter(Boolean)) if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)) throw new Error(`Not an email address: ${e}`);
    if (g.org.trn && !/^\d{15}$/.test(g.org.trn)) throw new Error('VAT TRN must be 15 digits');
    for (const u of g.org.sameAs) if (!isUrl(u)) throw new Error(`Social profile must be a full https:// address: ${u}`);
  }
  if (key === 'tracking') {
    const t = val as unknown as SettingsMap['tracking'];
    for (const [k, re] of Object.entries(ID_PATTERNS)) {
      const s = str((t as unknown as Record<string, unknown>)[k], 60);
      if (s && !re.test(s)) throw new Error(`${k}: "${s}" doesn't look like a valid ID.`);
      (t as unknown as Record<string, unknown>)[k] = s;
    }
    t.enhancedConversions = !!t.enhancedConversions;
    t.consent = { enabled: t.consent?.enabled !== false, text: str(t.consent?.text, 300) || DEFAULTS.tracking.consent.text };
  }
  if (key === 'verification') {
    for (const k of Object.keys(DEFAULTS.verification)) {
      let s = str(val[k], 200);
      const m = /content=["']([^"']+)["']/.exec(s); // accept the whole <meta …> tag and keep only the code
      if (m) s = m[1];
      if (s && !VERIFY_PATTERN.test(s)) throw new Error(`${k}: paste only the verification code.`);
      val[k] = s;
    }
  }
  if (key === 'robots') {
    const r = val as unknown as SettingsMap['robots'];
    r.extraRules = (Array.isArray(r.extraRules) ? r.extraRules : String(r.extraRules ?? '').split('\n')).map((l) => str(l, 200)).filter(Boolean).slice(0, 50);
    for (const l of r.extraRules) if (!/^(Allow|Disallow):\s*\/[^\s]*$/i.test(l)) throw new Error(`robots.txt: only "Allow: /path" or "Disallow: /path" lines are accepted ("${l}").`);
    r.aiBots = Object.fromEntries(AI_BOTS.map((b) => [b, r.aiBots?.[b] !== false]));
  }
  if (key === 'sitemap') {
    const s = val as unknown as SettingsMap['sitemap'];
    s.includeImages = !!s.includeImages;
    s.excludePaths = (Array.isArray(s.excludePaths) ? s.excludePaths : []).map((p) => str(p, 200)).filter((p) => p.startsWith('/')).slice(0, 100);
  }
  if (key === 'ai') {
    const a = val as unknown as SettingsMap['ai'];
    a.enabled = !!a.enabled;
    a.llmsIntro = str(a.llmsIntro, 2000);
  }
  return val as unknown as SettingsMap[K];
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validatePage(key: string, v: Partial<PageSeo>): PageSeo {
  const p: PageSeo = {
    ...EMPTY_PAGE,
    title: str(v.title, 120),
    description: str(v.description, 320),
    slug: '',
    canonical: str(v.canonical, 300),
    focus: str(v.focus, 80),
    secondary: (Array.isArray(v.secondary) ? v.secondary : []).map((s) => str(s, 80)).filter(Boolean).slice(0, 15),
    index: v.index === 'index' || v.index === 'noindex' ? v.index : 'default',
    ogImage: imageRef(str(v.ogImage, 500), 'Social image'),
    heroAlt: str(v.heroAlt, 200),
  };
  if (p.slug && !SLUG.test(p.slug)) throw new Error('URL: use lowercase letters, numbers and single hyphens only (e.g. desert-safari).');
  if (p.canonical && !isUrl(p.canonical)) throw new Error('Canonical URL must be a full https:// address.');
  return p;
}

// ---------- Page list and checks ----------

function checks(row: { title: string; description: string; focus: string; kind: string; heroAlt: string; indexable: boolean }, dupTitle: boolean) {
  const out: string[] = [];
  const t = row.title.length;
  const d = row.description.length;
  if (t < 30) out.push(`Title is short (${t} characters; aim for 30 to 60)`);
  if (t > 60) out.push(`Title is long (${t} characters; Google cuts after about 60)`);
  if (d < 70) out.push(`Description is short (${d} characters; aim for 70 to 160)`);
  if (d > 160) out.push(`Description is long (${d} characters; Google cuts after about 160)`);
  if (row.focus) {
    const f = row.focus.toLowerCase();
    if (!row.title.toLowerCase().includes(f)) out.push('Focus keyword not in title');
    if (!row.description.toLowerCase().includes(f)) out.push('Focus keyword not in description');
  }
  if (row.kind !== 'static' && !row.heroAlt) out.push('Hero image has no alt text');
  if (dupTitle) out.push('Same title as another page');
  return row.indexable ? out : out.filter((x) => !x.startsWith('Focus'));
}

async function pageRows(c: Ctx): Promise<(PageRow & { focus: string })[]> {
  const [settings, overrides, items] = await Promise.all([getSettings(c.env), getPageOverrides(c.env), c.items()]);
  const rows: (PageRow & { focus: string; heroAlt: string })[] = [];
  for (const sp of STATIC_PAGES) {
    const o = overrides[sp.path] ?? EMPTY_PAGE;
    const def = staticDefaults(sp.path, settings);
    rows.push({
      key: sp.path, path: sp.path, label: sp.label, kind: 'static',
      title: o.title || def.title, description: o.description || def.description,
      indexable: o.index === 'default' ? settings.global.defaultIndex : o.index === 'index',
      issues: [], edited: !!overrides[sp.path], focus: o.focus, heroAlt: 'n/a',
    });
  }
  for (const it of items) {
    const o = overrides[it.key] ?? EMPTY_PAGE;
    rows.push({
      key: it.key, path: it.path, label: it.label, kind: it.kind, heroImage: it.image,
      title: o.title || it.defaults.title, description: o.description || it.defaults.description,
      indexable: o.index === 'default' ? settings.global.defaultIndex : o.index === 'index',
      issues: [], edited: !!overrides[it.key], focus: o.focus, heroAlt: o.heroAlt,
    });
  }
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.title.toLowerCase(), (seen.get(r.title.toLowerCase()) ?? 0) + 1);
  for (const r of rows) r.issues = checks(r, (seen.get(r.title.toLowerCase()) ?? 0) > 1);
  return rows;
}

// ---------- Handlers ----------

type H = (c: Ctx) => Promise<unknown>;
const OWNER_ONLY = new Set(['partner_payout', 'users_list', 'user_save', 'user_delete', 'live_setup']);

const H: Record<string, H> = {
  me: async ({ me }) => ({ email: me.e, role: me.r }),

  dashboard: async (c) => {
    const d = db(c.env);
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const [rows, nf, nfNew, hist, settings, leads] = await Promise.all([
      pageRows(c),
      d.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(hits),0) AS h FROM not_found WHERE last_seen >= ?').bind(weekAgo).first<{ n: number; h: number }>(),
      d.prepare('SELECT COUNT(*) AS n FROM not_found WHERE first_seen >= ?').bind(weekAgo).first<{ n: number }>(),
      d.prepare('SELECT id, at, email, kind, item, summary FROM history ORDER BY id DESC LIMIT 8').all(),
      getSettings(c.env),
      d.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(value),0) AS v FROM leads WHERE at >= ? AND kind = ?').bind(weekAgo, 'booking').first<{ n: number; v: number }>(),
    ]);
    const issues = rows.flatMap((r) => r.issues.map((i) => ({ key: r.key, path: r.path, label: r.label, issue: i })));
    const totalChecks = rows.length * 4;
    const score = Math.max(0, Math.round(100 - (issues.length / Math.max(1, totalChecks)) * 100));
    const t = settings.tracking;
    const tags = { ga4: !!t.ga4, ads: !!t.adsId, gtm: !!t.gtm, meta: !!t.metaPixel, clarity: !!t.clarity, pinterest: !!t.pinterest, bing: !!t.bingUet };
    const top404 = await d.prepare('SELECT path, hits, last_seen AS lastSeen FROM not_found WHERE last_seen >= ? ORDER BY hits DESC LIMIT 5').bind(weekAgo).all();
    return {
      score,
      pages: { total: rows.length, indexable: rows.filter((r) => r.indexable).length, countries: rows.filter((r) => r.kind !== 'static').length },
      notFound: { paths: nf?.n ?? 0, hits: nf?.h ?? 0, newPaths: nfNew?.n ?? 0, top: top404.results },
      tags,
      issues: issues.slice(0, 12),
      issueCount: issues.length,
      history: hist.results,
      applications: { count: leads?.n ?? 0, value: leads?.v ?? 0 },
    };
  },

  settings_get: async (c) => getSettings(c.env),

  settings_save: async (c) => {
    const key = str(c.params.key) as SettingsKey;
    if (!(key in DEFAULTS)) throw new Error('Unknown settings section.');
    const value = validateSettings(key, c.params.value);
    const before = (await getSettings(c.env))[key];
    await db(c.env).prepare('INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by').bind(key, JSON.stringify(value), now(), c.me.e).run();
    await addHistory(c.env, c.me.e, 'settings', key, `Updated ${key} settings`, before, value);
    dropSnapshot();
    return { ok: true, value };
  },

  pages_list: async (c) => pageRows(c),

  page_get: async (c) => {
    const key = str(c.params.key, 120);
    const [settings, overrides, items] = await Promise.all([getSettings(c.env), getPageOverrides(c.env), c.items()]);
    const o = overrides[key] ?? EMPTY_PAGE;
    const it = items.find((x) => x.key === key);
    if (it) return { key, kind: it.kind, label: it.label, heroImage: it.image, path: it.path, defaults: it.defaults, override: o, host: settings.global.canonicalHost, defaultIndex: settings.global.defaultIndex };
    const sp = STATIC_PAGES.find((p) => p.path === key);
    if (!sp) throw new Error('This page is not on the website right now.');
    return { key, kind: 'static', label: sp.label, path: sp.path, defaults: staticDefaults(sp.path, settings), override: o, host: settings.global.canonicalHost, defaultIndex: settings.global.defaultIndex };
  },

  page_save: async (c) => {
    const key = str(c.params.key, 120);
    if (!STATIC_PAGES.some((p) => p.path === key) && !(await c.items()).some((x) => x.key === key)) throw new Error('Unknown page.');
    const p = validatePage(key, (c.params.data ?? {}) as Partial<PageSeo>);
    const overrides = await getPageOverrides(c.env);
    const before = overrides[key] ?? null;
    const d = db(c.env);
    const empty = JSON.stringify(p) === JSON.stringify(EMPTY_PAGE);
    if (empty) await d.prepare('DELETE FROM page_seo WHERE page_key = ?').bind(key).run();
    else await d.prepare('INSERT INTO page_seo (page_key, data, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(page_key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by').bind(key, JSON.stringify(p), now(), c.me.e).run();
    await addHistory(c.env, c.me.e, 'page', key, `Updated page SEO: ${key}`, before, empty ? null : p);
    dropSnapshot();
    return { ok: true };
  },

  redirects_list: async (c) => {
    const { results } = await db(c.env).prepare('SELECT from_path AS "from", to_url AS "to", code, note, hits, auto, created_at AS createdAt, created_by AS createdBy FROM redirects ORDER BY created_at DESC').all();
    return results;
  },

  redirect_save: async (c) => {
    const from = str(c.params.from, 300).replace(/\/+$/, '') || '/';
    const code = Number(c.params.code) === 410 ? 410 : Number(c.params.code) === 302 ? 302 : 301;
    let to = str(c.params.to, 500);
    const note = str(c.params.note, 200);
    if (!/^\/[^\s?#]*$/.test(from) || from === '/' || from.startsWith('/api/') || from.startsWith('/admin') || from.startsWith('/assets/')) throw new Error('From must be a path on this site, like /old-page (not the home page, /api, /admin or /assets).');
    if (code === 410) to = '';
    else if (!(/^\/[^\s]*$/.test(to) || isUrl(to))) throw new Error('To must be a path like /things-to-do/dubai or a full https:// address.');
    if (to === from) throw new Error('A page cannot redirect to itself.');
    const d = db(c.env);
    const before = await d.prepare('SELECT * FROM redirects WHERE from_path = ?').bind(from).first();
    await d.prepare('INSERT INTO redirects (from_path, to_url, code, note, hits, auto, created_at, created_by) VALUES (?, ?, ?, ?, 0, 0, ?, ?) ON CONFLICT(from_path) DO UPDATE SET to_url = excluded.to_url, code = excluded.code, note = excluded.note, auto = 0').bind(from, to, code, note, now(), c.me.e).run();
    await d.prepare('DELETE FROM not_found WHERE path = ?').bind(from).run();
    await addHistory(c.env, c.me.e, 'redirect', from, code === 410 ? `Marked ${from} as gone (410)` : `Redirect ${from} → ${to}`, before, { from_path: from, to_url: to, code, note });
    dropSnapshot();
    return { ok: true };
  },

  redirect_delete: async (c) => {
    const from = str(c.params.from, 300);
    const d = db(c.env);
    const before = await d.prepare('SELECT * FROM redirects WHERE from_path = ?').bind(from).first();
    await d.prepare('DELETE FROM redirects WHERE from_path = ?').bind(from).run();
    await addHistory(c.env, c.me.e, 'redirect', from, `Removed redirect ${from}`, before, null);
    dropSnapshot();
    return { ok: true };
  },

  notfound_list: async (c) => {
    const { results } = await db(c.env).prepare('SELECT path, hits, first_seen AS firstSeen, last_seen AS lastSeen, referrer FROM not_found ORDER BY last_seen DESC LIMIT 300').all();
    return results;
  },

  notfound_delete: async (c) => {
    const path = str(c.params.path, 300);
    if (path === '*') await db(c.env).prepare('DELETE FROM not_found').run();
    else await db(c.env).prepare('DELETE FROM not_found WHERE path = ?').bind(path).run();
    return { ok: true };
  },

  history_list: async (c) => {
    const { results } = await db(c.env).prepare('SELECT id, at, email, kind, item, summary, before IS NOT NULL OR after IS NOT NULL AS canUndo FROM history ORDER BY id DESC LIMIT 200').all();
    return results;
  },

  history_undo: async (c) => {
    const id = String(c.params.id ?? '');
    const d = db(c.env);
    const h = await d.prepare('SELECT * FROM history WHERE id = ?').bind(id).first<{ kind: string; item: string; before: string | null; after: string | null }>();
    if (!h) throw new Error('Change not found.');
    const before = h.before ? JSON.parse(h.before) : null;
    if (h.kind === 'settings') {
      if (!before) throw new Error('Nothing to restore.');
      await d.prepare('INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by').bind(h.item, JSON.stringify(before), now(), c.me.e).run();
    } else if (h.kind === 'page') {
      if (before) await d.prepare('INSERT INTO page_seo (page_key, data, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(page_key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by').bind(h.item, JSON.stringify(before), now(), c.me.e).run();
      else await d.prepare('DELETE FROM page_seo WHERE page_key = ?').bind(h.item).run();
    } else if (h.kind === 'redirect') {
      if (before) await d.prepare('INSERT INTO redirects (from_path, to_url, code, note, hits, auto, created_at, created_by) VALUES (?, ?, ?, ?, 0, 0, ?, ?) ON CONFLICT(from_path) DO UPDATE SET to_url = excluded.to_url, code = excluded.code, note = excluded.note').bind(before.from_path, before.to_url, before.code, before.note ?? '', now(), c.me.e).run();
      else await d.prepare('DELETE FROM redirects WHERE from_path = ?').bind(h.item).run();
    } else throw new Error('This change cannot be undone here.');
    await addHistory(c.env, c.me.e, h.kind, h.item, `Undid change #${id}`, h.after ? JSON.parse(h.after) : null, before);
    dropSnapshot();
    return { ok: true };
  },

  chat_logs: async (c) => {
    const days = Math.min(90, Math.max(1, Number(c.params.days) || 7));
    const since = new Date(Date.now() - days * 864e5).toISOString();
    const d = db(c.env);
    await d.exec('CREATE TABLE IF NOT EXISTS chat_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, sid TEXT, page TEXT, question TEXT, reply TEXT, tools TEXT, error TEXT, ms INTEGER)');
    await d.exec('CREATE TABLE IF NOT EXISTS chat_enquiries (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT, name TEXT, company TEXT, email TEXT, phone TEXT, country TEXT, details TEXT, ip TEXT)');
    const [log, enq] = await Promise.all([
      d.prepare('SELECT id, at, sid, page, question, reply, tools, error, ms FROM chat_log WHERE at >= ? ORDER BY id DESC LIMIT 1000').bind(since).all(),
      d.prepare('SELECT id, at, kind, name, company, email, phone, country, details FROM chat_enquiries WHERE at >= ? ORDER BY id DESC LIMIT 300').bind(since).all(),
    ]);
    return { log: log.results, enquiries: enq.results };
  },

  reviews_list: async (c) => adminReviews(c.env, String(c.params.status ?? '') || undefined),
  review_save: async (c) => {
    const id = String(c.params.id ?? '');
    const r = await adminReviewSave(c.env, { id, status: c.params.status as string | undefined, reply: c.params.reply as string | undefined });
    await addHistory(c.env, c.me.e, 'review', String(id), `Review ${id}: ${c.params.status ?? 'reply'}`, null, null).catch(() => {});
    return r;
  },

  /** BnB partner sales: commission is earned once the trip is over; mark it paid out after paying the partner. */
  partner_sales: async (c) => {
    const sales = await listSales(c.env);
    return { sales, totals: totals(sales) };
  },
  partner_payout: async (c) => {
    const ids = Array.isArray(c.params.bookingIds) ? (c.params.bookingIds as unknown[]).map(String).slice(0, 200) : [];
    const ref = str(c.params.ref, 120);
    if (!ref) throw new Error('Enter the payment reference.');
    const n = await markPaidOut(c.env, ids, ref);
    await addHistory(c.env, c.me.e, 'partner', ids.join(',').slice(0, 200), `Marked ${n} partner sale(s) paid out (${ref})`, null, null).catch(() => {});
    return { ok: true, count: n };
  },

  leads_list: async (c) => {
    const days = Math.min(365, Math.max(1, Number(c.params.days) || 30));
    const since = new Date(Date.now() - days * 864e5).toISOString();
    const { results } = await db(c.env).prepare('SELECT id, at, kind, ref, email, value, attribution FROM leads WHERE at >= ? ORDER BY id DESC LIMIT 500').bind(since).all<{ id: number; at: string; kind: string; ref: string; email: string; value: number; attribution: string }>();
    return results.map((r) => {
      let a: Record<string, Record<string, string>> = {};
      try {
        a = JSON.parse(r.attribution || '{}');
      } catch {
        /* ignore */
      }
      const t = a.last ?? a.first ?? {};
      return {
        id: r.id, at: r.at, kind: r.kind, ref: r.ref, email: r.email, value: r.value,
        source: t.utm_source || t.source || '', medium: t.utm_medium || t.medium || '', campaign: t.utm_campaign || '',
        landing: t.landing || '', device: t.device || '', clickId: t.gclid ? 'gclid' : t.gbraid ? 'gbraid' : t.wbraid ? 'wbraid' : t.fbclid ? 'fbclid' : t.msclkid ? 'msclkid' : '',
        first: a.first ?? null, last: a.last ?? null,
      };
    });
  },

  media_upload: async (c) => {
    const mime = str(c.params.mime, 40);
    if (!/^image\/(png|jpeg|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)$/.test(mime)) throw new Error('Upload a PNG, JPG, WebP, GIF, SVG or ICO image.');
    const b64 = str(c.params.data, 3_000_000).replace(/^data:[^,]+,/, '');
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    if (bytes.length > 1_500_000) throw new Error('Image is too large (max 1.5 MB).');
    if (mime === 'image/svg+xml' && /<script|on\w+=|javascript:/i.test(new TextDecoder().decode(bytes))) throw new Error('This SVG contains scripts and cannot be used.');
    const id = `m_${Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16)}`;
    await db(c.env).prepare('INSERT INTO media (id, mime, data, name, size, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, mime, bytes, str(c.params.name, 120), bytes.length, now(), c.me.e).run();
    return { id, url: `/media/${id}` };
  },

  /** One-off: on ClickUrTrip LIVE, ticks OlaVoyage.ae on products (and fills website prices) and on transfer rates. */
  live_setup: async (c) => {
    if (!c.env.BUBBLE_API_TOKEN) throw new Error('The ClickUrTrip API token is not set.');
    const run = async (wf: string) => {
      const res = await fetch(`https://clickurtrip.com/api/1.1/wf/${wf}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${c.env.BUBBLE_API_TOKEN}`, 'content-type': 'application/json' },
        body: '{}',
      });
      const text = (await res.text()).slice(0, 300);
      if (!res.ok) throw new Error(`ClickUrTrip live answered ${res.status} for ${wf}: ${text}`);
      return text;
    };
    const answer = [await run('ov-fill-selling-channels'), await run('ov-fill-transfer-channels')].join(' | ');
    await addHistory(c.env, c.me.e, 'setting', 'clickurtrip-live', 'Ran live setup (activity and transfer selling channels)', null, null);
    return { ok: true, answer };
  },

  users_list: async (c) => {
    const { results } = await db(c.env).prepare('SELECT email, role, name, active, last_login AS lastLogin FROM admin_users ORDER BY role DESC, email').all();
    return results;
  },

  user_save: async (c) => {
    const email = str(c.params.email, 120).toLowerCase();
    const role: AdminRole = c.params.role === 'owner' ? 'owner' : 'marketing';
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email.');
    const active = c.params.active === false ? 0 : 1;
    if (email === c.me.e && (role !== 'owner' || !active)) throw new Error("You can't remove your own owner access.");
    await db(c.env).prepare('INSERT INTO admin_users (email, role, name, active, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET role = excluded.role, name = excluded.name, active = excluded.active').bind(email, role, str(c.params.name, 80), active, now()).run();
    await addHistory(c.env, c.me.e, 'user', email, `${active ? 'Saved' : 'Disabled'} admin user ${email} (${role})`, undefined, undefined);
    return { ok: true };
  },

  user_delete: async (c) => {
    const email = str(c.params.email, 120).toLowerCase();
    if (email === c.me.e) throw new Error("You can't delete yourself.");
    await db(c.env).prepare('DELETE FROM admin_users WHERE email = ?').bind(email).run();
    await addHistory(c.env, c.me.e, 'user', email, `Removed admin user ${email}`, undefined, undefined);
    return { ok: true };
  },
};

export async function handleAdmin(request: Request, env: Env, items: () => Promise<SeoItem[]>): Promise<Response> {
  if (!env.ADMIN_DB) return error(503, 'Admin database is not connected.');
  const url = new URL(request.url);
  const name = url.pathname.replace(/^\/api\/admin\/?/, '').replace(/\/+$/, '');
  const secure = url.protocol === 'https:';
  const noStore = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  try {
    await ensureSchema(env);
    const params = await readParams(request);

    if (name === 'login_send') {
      const email = str(params.email, 120).toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) return error(400, 'Enter a valid email.');
      const user = await db(env).prepare('SELECT active FROM admin_users WHERE email = ?').bind(email).first<{ active: number }>();
      // Same answer whether or not the email is approved, so the list of admins can't be guessed.
      if (!user?.active) return json({ sent: true }, { headers: noStore });
      if (!(await canSend(`admin:${email}`))) return error(429, 'Please wait 30 seconds before asking for another code.');
      const { code, cookie } = await createChallenge(env, `admin:${email}`, secure);
      await sendMail(env, { email }, `${code} is your Ola Voyage admin code`, codeEmail(code));
      return json({ sent: true }, { headers: { ...noStore, 'set-cookie': cookie } });
    }
    if (name === 'login_verify') {
      const email = str(params.email, 120).toLowerCase();
      const user = await db(env).prepare('SELECT role, active FROM admin_users WHERE email = ?').bind(email).first<{ role: AdminRole; active: number }>();
      const check = await verifyChallenge(env, request, `admin:${email}`, str(params.code, 10));
      if (check !== 'ok' || !user?.active) {
        const msg = check === 'locked' ? 'Too many wrong codes. Ask for a new code in 15 minutes.' : check === 'expired' ? 'That code has expired. Ask for a new one.' : 'That code is not right.';
        return error(check === 'locked' ? 429 : 401, msg);
      }
      await db(env).prepare('UPDATE admin_users SET last_login = ? WHERE email = ?').bind(now(), email).run();
      const headers = new Headers(noStore);
      headers.append('set-cookie', await adminCookie(env, email, user.role, secure));
      headers.append('set-cookie', clearChallengeCookie());
      return json({ email, role: user.role }, { headers });
    }
    if (name === 'logout') return json({ ok: true }, { headers: { ...noStore, 'set-cookie': `${COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0` } });

    const me = await readAdmin(env, request);
    if (!me) return error(401, 'Please sign in.', 'admin_login');
    // Writes need the panel's own header (blocks forms posted from other sites).
    if (request.method !== 'GET' && request.headers.get('x-vc-admin') !== '1') return error(403, 'Forbidden');
    if (OWNER_ONLY.has(name) && me.r !== 'owner') return error(403, 'Only the owner can manage users.');
    const h = H[name];
    if (!h) return error(404, `Unknown admin action: ${name}`);
    const result = await h({ env, request, params, me, items });
    return json(result, { headers: noStore });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Something went wrong.';
    return error(400, msg);
  }
}

/** /media/<id>: images uploaded in the panel (logo, favicon, social images). */
export async function serveMedia(env: Env, id: string): Promise<Response> {
  if (!env.ADMIN_DB || !/^m_[a-z0-9]{10,40}$/.test(id)) return new Response('Not found', { status: 404 });
  await ensureSchema(env);
  const row = await db(env).prepare('SELECT mime, data FROM media WHERE id = ?').bind(id).first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!row) return new Response('Not found', { status: 404 });
  const body = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data as number[]);
  return new Response(body, { headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } });
}
