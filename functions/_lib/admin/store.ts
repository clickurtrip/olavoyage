// Admin data in Cloudflare D1: settings, page SEO, redirects, 404 log, change history, media, leads, users.
// Tables are created on first use. Public pages read a small config snapshot kept in memory for a minute,
// so D1 is read at most about once a minute per Cloudflare location.
import { DEFAULTS, EMPTY_PAGE, type PageSeo, type SettingsKey, type SettingsMap } from '../../../shared/admin';
import type { D1Like, Env } from '../env';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS admin_users (email TEXT PRIMARY KEY, role TEXT NOT NULL, name TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT, last_login TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT, updated_by TEXT)`,
  `CREATE TABLE IF NOT EXISTS page_seo (page_key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT, updated_by TEXT)`,
  `CREATE TABLE IF NOT EXISTS redirects (from_path TEXT PRIMARY KEY, to_url TEXT NOT NULL, code INTEGER NOT NULL, note TEXT, hits INTEGER NOT NULL DEFAULT 0, auto INTEGER NOT NULL DEFAULT 0, created_at TEXT, created_by TEXT)`,
  `CREATE TABLE IF NOT EXISTS not_found (path TEXT PRIMARY KEY, hits INTEGER NOT NULL DEFAULT 0, first_seen TEXT, last_seen TEXT, referrer TEXT)`,
  `CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, email TEXT, kind TEXT, item TEXT, summary TEXT, before TEXT, after TEXT)`,
  `CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL, name TEXT, size INTEGER, created_at TEXT, created_by TEXT)`,
  `CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT, ref TEXT, email TEXT, value REAL, attribution TEXT)`,
  `CREATE TABLE IF NOT EXISTS snapshots (key TEXT PRIMARY KEY, value BLOB NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS leads_at ON leads (at)`,
  `CREATE INDEX IF NOT EXISTS history_at ON history (at)`,
];

/** First admins (agreed 26 Nov 2026). The owner can add more from the panel. */
const SEED_USERS: [string, string][] = [
  ['info@olavoyage.ae', 'owner'],
  ['update@gossiph.com', 'marketing'],
];

let ready: Promise<void> | null = null;

export function db(env: Env): D1Like {
  if (!env.ADMIN_DB) throw new Error('Admin database is not connected.');
  return env.ADMIN_DB;
}

export async function ensureSchema(env: Env) {
  if (!env.ADMIN_DB) return;
  if (!ready) {
    ready = (async () => {
      const d = db(env);
      await d.batch(SCHEMA.map((s) => d.prepare(s)));
      const now = new Date().toISOString();
      await d.batch(SEED_USERS.map(([e, r]) => d.prepare('INSERT OR IGNORE INTO admin_users (email, role, active, created_at) VALUES (?, ?, 1, ?)').bind(e, r, now)));
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const parse = <T>(s: unknown, fallback: T): T => {
  try {
    return typeof s === 'string' ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

/** Deep-merge saved values over defaults, so new fields get their default. */
function merge<T>(base: T, saved: unknown): T {
  if (!saved || typeof saved !== 'object' || Array.isArray(base)) return (saved as T) ?? base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = b && typeof b === 'object' && !Array.isArray(b) && v && typeof v === 'object' && !Array.isArray(v) ? merge(b, v) : v;
  }
  return out as T;
}

export async function getSettings(env: Env): Promise<SettingsMap> {
  await ensureSchema(env);
  const { results } = await db(env).prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const saved = Object.fromEntries(results.map((r) => [r.key, parse(r.value, null)]));
  return Object.fromEntries((Object.keys(DEFAULTS) as SettingsKey[]).map((k) => [k, merge(DEFAULTS[k], saved[k])])) as SettingsMap;
}

export async function getPageOverrides(env: Env): Promise<Record<string, PageSeo>> {
  await ensureSchema(env);
  const { results } = await db(env).prepare('SELECT page_key, data FROM page_seo').all<{ page_key: string; data: string }>();
  return Object.fromEntries(results.map((r) => [r.page_key, { ...EMPTY_PAGE, ...parse<Partial<PageSeo>>(r.data, {}) }]));
}

export type Redirect = { to: string; code: number };
export async function getRedirects(env: Env): Promise<Record<string, Redirect>> {
  await ensureSchema(env);
  const { results } = await db(env).prepare('SELECT from_path, to_url, code FROM redirects').all<{ from_path: string; to_url: string; code: number }>();
  return Object.fromEntries(results.map((r) => [r.from_path, { to: r.to_url, code: r.code }]));
}

// ---------- Public config snapshot (cached per isolate) ----------

export type PublicConfig = { settings: SettingsMap; pages: Record<string, PageSeo>; redirects: Record<string, Redirect>; slugs: Record<string, string> };
let snap: { at: number; data: PublicConfig } | null = null;
const SNAP_TTL = 60_000;

const EMPTY_CONFIG: PublicConfig = { settings: DEFAULTS, pages: {}, redirects: {}, slugs: {} };

/** Settings for public pages. Never throws: without the database the site uses the defaults. */
export async function publicConfig(env: Env): Promise<PublicConfig> {
  if (!env.ADMIN_DB) return EMPTY_CONFIG;
  if (snap && Date.now() - snap.at < SNAP_TTL) return snap.data;
  try {
    const [settings, pages, redirects] = await Promise.all([getSettings(env), getPageOverrides(env), getRedirects(env)]);
    const slugs: Record<string, string> = {};
    snap = { at: Date.now(), data: { settings, pages, redirects, slugs } };
    return snap.data;
  } catch (e) {
    console.error('publicConfig', e);
    return snap?.data ?? EMPTY_CONFIG;
  }
}

/** After an admin change, so the editor's own next page view shows it straight away. */
export const dropSnapshot = () => {
  snap = null;
};

// ---------- 404 log, redirect hits, leads ----------

export async function log404(env: Env, path: string, referrer: string) {
  if (!env.ADMIN_DB || path.length > 300) return;
  const now = new Date().toISOString();
  try {
    await ensureSchema(env);
    await db(env)
      .prepare(
        'INSERT INTO not_found (path, hits, first_seen, last_seen, referrer) VALUES (?, 1, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET hits = hits + 1, last_seen = excluded.last_seen, referrer = CASE WHEN excluded.referrer <> \'\' THEN excluded.referrer ELSE not_found.referrer END',
      )
      .bind(path, now, now, referrer.slice(0, 300))
      .run();
  } catch (e) {
    console.error('log404', e);
  }
}

export async function countRedirectHit(env: Env, from: string) {
  try {
    await db(env).prepare('UPDATE redirects SET hits = hits + 1 WHERE from_path = ?').bind(from).run();
  } catch {
    /* counting is best effort */
  }
}

export async function saveLead(env: Env, kind: string, ref: string, email: string, value: number, attribution: unknown) {
  if (!env.ADMIN_DB) return;
  try {
    await ensureSchema(env);
    const a = JSON.stringify(attribution ?? {}).slice(0, 6000);
    await db(env).prepare('INSERT INTO leads (at, kind, ref, email, value, attribution) VALUES (?, ?, ?, ?, ?, ?)').bind(new Date().toISOString(), kind, ref, email, value, a).run();
  } catch (e) {
    console.error('saveLead', e);
  }
}

// ---------- History ----------

export async function addHistory(env: Env, email: string, kind: string, item: string, summary: string, before: unknown, after: unknown) {
  await db(env)
    .prepare('INSERT INTO history (at, email, kind, item, summary, before, after) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), email, kind, item, summary, before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after))
    .run();
}
