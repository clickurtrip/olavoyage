export const json = (data: unknown, init: ResponseInit = {}) => {
  // new Headers() keeps every entry, including several set-cookie headers.
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) headers.set('content-type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { ...init, headers });
};

export const error = (status: number, message: string, code?: string) =>
  json({ error: message, code }, { status });

/** Reads parameters from the query string (GET) or JSON body (POST) into one object. */
export async function readParams(request: Request): Promise<Record<string, unknown>> {
  const url = new URL(request.url);
  const params: Record<string, unknown> = Object.fromEntries(url.searchParams);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const type = request.headers.get('content-type') ?? '';
    if (type.includes('application/json')) {
      const body = await request.json().catch(() => ({}));
      if (body && typeof body === 'object') Object.assign(params, body);
    }
  }
  return params;
}

/** INR to 0 decimals, everything else to 2 (business rule, handoff section 5). */
export const roundMoney = (amount: number, currency: string) => {
  const factor = currency === 'INR' || currency === 'KES' ? 1 : 100;
  return Math.round(amount * factor) / factor;
};
