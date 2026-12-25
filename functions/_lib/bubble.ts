// Calls a Bubble backend workflow exposed as an API endpoint.
// The bearer token is read from the server environment and never reaches the browser.
import type { Env } from './env';

export class BubbleError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Workflows that only read (safe to give up on). */
const READ = /(_list|_detail|_data|_transfers|_lookup|_rates|_quote|_places|_routes)$/;

export async function callBubble<T = unknown>(env: Env, endpoint: string, body: Record<string, unknown>): Promise<T> {
  const base = env.BUBBLE_API_BASE!.replace(/\/+$/, '');
  const res = await fetch(`${base}/${endpoint}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.BUBBLE_API_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    // Never let a stuck ClickUrTrip workflow hang a page: reads give up after 20 s, writes after 60 s.
    signal: AbortSignal.timeout(READ.test(endpoint) ? 20_000 : 60_000),
  }).catch((e: unknown) => {
    throw new BubbleError(`Bubble ${endpoint} did not answer in time`, (e as Error)?.name === 'TimeoutError' ? 504 : 502);
  });
  const raw = await res.text();
  let data: unknown = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }
  // Some workflows return their JSON as a text string; parse it once more.
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      /* keep as text */
    }
  }
  const d = data as { response?: unknown; message?: string } | null;
  if (!res.ok) throw new BubbleError(d?.message ?? `Bubble ${endpoint} failed`, res.status);
  if (data === null) throw new BubbleError(`Bubble ${endpoint} returned text that is not JSON: ${raw.slice(0, 300)}`, 502);
  // Backend workflows wrap their "Return data from API" values in `response`.
  // A workflow may also return its whole JSON as one text value named `json`.
  let result = (d?.response ?? data) as unknown;
  if (typeof result === 'string') {
    try {
      result = JSON.parse(result);
    } catch {
      /* keep as text */
    }
  }
  const r = result as Record<string, unknown> | null;
  if (r && typeof r.json === 'string') return JSON.parse(r.json) as T;
  return r as T;
}

/** Short sample of a value, for error messages while connecting endpoints. */
export const sample = (v: unknown) => {
  try {
    return JSON.stringify(v).slice(0, 300);
  } catch {
    return String(v).slice(0, 300);
  }
};
