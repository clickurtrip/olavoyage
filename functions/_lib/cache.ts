// Edge cache for public, read-only data (destinations, tours, packages, routes) so most
// visits never reach Bubble. Bubble calls /api/cache_purge when staff change a rate.
// The cache key includes a "generation" number; a purge bumps it, which makes
// every older entry unreachable without having to list or delete them.

const TTL_SECONDS = 10 * 60; // 10 minutes, so price changes in ClickUrTrip show quickly (was 1 hour)
const GEN_KEY = 'https://cache.olavoyage.internal/__generation';

const edgeCache = (): Cache | null =>
  typeof caches !== 'undefined' && 'default' in caches ? (caches as unknown as { default: Cache }).default : null;

// Remembered for a few seconds per isolate: every Cache API call counts towards Cloudflare's
// per-request subrequest limit, and one page can ask for many cached answers.
let genMemo: { at: number; v: Promise<string> } | null = null;
async function generation(cache: Cache): Promise<string> {
  if (genMemo && Date.now() - genMemo.at < 5000) return genMemo.v;
  const v = cache.match(GEN_KEY).then((hit) => (hit ? hit.text() : '0'));
  genMemo = { at: Date.now(), v };
  return v;
}

// The same answer asked for twice at once (e.g. the activity list via destinations and activities) loads once.
const inFlight = new Map<string, Promise<unknown>>();

/** Bump when the shape of cached answers changes, so old copies are ignored. */
const CACHE_VERSION = 'v22';

export async function cached<T>(name: string, params: Record<string, unknown>, load: () => Promise<T>): Promise<T> {
  const cache = edgeCache();
  if (!cache) return load(); // local dev without Cloudflare runtime
  const gen = await generation(cache);
  const qs = new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)])
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const key = `https://cache.olavoyage.internal/${CACHE_VERSION}/${gen}/${name}?${qs}`;
  const pending = inFlight.get(key);
  if (pending) return pending as Promise<T>;
  const p = (async () => {
    const hit = await cache.match(key);
    if (hit) return hit.json() as Promise<T>;
    return store(cache, key, await load());
  })();
  inFlight.set(key, p);
  try {
    return await p;
  } finally {
    inFlight.delete(key);
  }
}

async function store<T>(cache: Cache, key: string, data: T): Promise<T> {
  // Never cache an empty answer (e.g. not found), so a fix shows up straight away.
  if (data == null || (Array.isArray(data) && data.length === 0)) return data;
  await cache.put(
    key,
    new Response(JSON.stringify(data), {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${TTL_SECONDS}` },
    }),
  );
  return data;
}

export async function purgeAll(): Promise<void> {
  const cache = edgeCache();
  if (!cache) return;
  genMemo = null;
  const next = String(Number(await generation(cache)) + 1);
  genMemo = null;
  await cache.put(GEN_KEY, new Response(next, { headers: { 'cache-control': 'public, max-age=31536000' } }));
}
