// One shared copy of each public Bubble answer, kept in D1 for every Cloudflare location.
//
// Why: cache.ts (caches.default) is a separate cache in each Cloudflare data centre. With visitors and
// crawlers coming through many of them, each one asked Bubble again every 10 minutes. On 28 Dec 2026
// ov_transfer_data alone ran ~160 times a day at ~25 WU each (~4,000 WU a day), ov_activities_list ~210 times.
//
// A snapshot is loaded from Bubble once, stored gzip-compressed, and served from D1 everywhere until it is
// older than maxAge or dropped (/api/cache_purge from ClickUrTrip, an admin review change). If Bubble fails,
// the previous copy is served instead of an error. The edge cache still sits in front, so D1 is read at most
// once every 10 minutes per location and key.
import { db, ensureSchema } from './admin/store';
import type { Env } from './env';

const HOUR = 3600;
/** How long a copy is trusted before Bubble is asked again (seconds). Purges and admin changes cut it short. */
export const SNAPSHOT_AGE = { reviews: 24 * HOUR, prices: 6 * HOUR, offers: HOUR, stats: HOUR } as const;

type Row = { value: ArrayBuffer | number[]; updated_at: string };

async function gzip(text: string): Promise<Uint8Array> {
  const s = new Response(text).body!.pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

async function gunzip(data: ArrayBuffer | number[]): Promise<string> {
  const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : Uint8Array.from(data);
  const s = new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).text();
}

const unpack = async <T>(row: Row) => JSON.parse(await gunzip(row.value)) as T;

/** While a copy is being refreshed, other requests keep serving the old one instead of also calling Bubble. */
const REFRESH_GRACE_SEC = 60;

/**
 * The shared copy of `key`; loads it from Bubble when it is missing or older than maxAgeSec.
 * Bubble is called at most once per key per maxAgeSec, however many visitors or locations ask: the first
 * request to find the copy expired "claims" the refresh (an UPDATE that only one request can win), the others
 * serve the old copy. An empty list is stored too, so a feed with nothing in it costs one call a day, not one
 * per visitor.
 */
export async function snapshot<T>(env: Env, key: string, maxAgeSec: number, load: () => Promise<T>): Promise<T> {
  if (!env.ADMIN_DB) return load(); // local dev without D1
  await ensureSchema(env);
  const d = db(env);
  const row = await d.prepare('SELECT value, updated_at FROM snapshots WHERE key = ?').bind(key).first<Row>().catch(() => null);
  if (row && Date.now() - Date.parse(row.updated_at) < maxAgeSec * 1000) return unpack<T>(row);
  if (row) {
    // Expired: claim the refresh by moving the copy's time forward a little. If another request got there
    // first (0 rows changed), serve the old copy and leave the refresh to it.
    const claimed = new Date(Date.now() - maxAgeSec * 1000 + REFRESH_GRACE_SEC * 1000).toISOString();
    const r = await d.prepare('UPDATE snapshots SET updated_at = ? WHERE key = ? AND updated_at = ?').bind(claimed, key, row.updated_at).run().catch(() => null) as { meta?: { changes?: number } } | null;
    if (!r?.meta?.changes) return unpack<T>(row);
  }
  let data: T;
  try {
    data = await load();
  } catch (e) {
    if (!row) throw e;
    console.error(`snapshot ${key}: Bubble failed, serving the copy from ${row.updated_at}`, e);
    return unpack<T>(row); // the claim's grace period expires on its own, then the next request tries again
  }
  if (data == null) return data; // "not found" is never kept, so a fix shows up straight away
  await d
    .batch([
      d.prepare('INSERT INTO snapshots (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(key, await gzip(JSON.stringify(data)), new Date().toISOString()),
      // Copies nobody has asked for in a week (e.g. a country page that is gone) are tidied away.
      d.prepare('DELETE FROM snapshots WHERE updated_at < ?').bind(new Date(Date.now() - 7 * 86400e3).toISOString()),
    ])
    .catch((e) => console.error(`snapshot ${key}: not stored`, e));
  return data;
}

/** Drop stored copies (all, or those whose key starts with prefix) so the next visitor gets fresh data. */
export async function dropSnapshots(env: Env, prefix = ''): Promise<void> {
  if (!env.ADMIN_DB) return;
  await ensureSchema(env);
  await db(env).prepare('DELETE FROM snapshots WHERE key LIKE ?').bind(`${prefix}%`).run().catch((e) => console.error('dropSnapshots', e));
}
