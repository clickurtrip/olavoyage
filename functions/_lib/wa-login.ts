// WhatsApp login ("reverse OTP"): the guest SENDS a code to our WhatsApp Business number, we send nothing.
// 1. wa_start: guest gives their mobile; we make a code like OLA-7K2M9X and a wa.me link with the code typed in.
// 2. Guest taps Send in WhatsApp. Meta posts the message to /api/wa/webhook (signed with the app secret),
//    or, when Ola Voyage shares the ClickUrTrip number, ClickUrTrip forwards OLA- codes to /api/wa/forward.
//    Same design as the ClickUrTrip supplier portal login, with the data kept in D1 here.
//    If the sender's number matches the mobile and the code is fresh, the attempt is marked verified.
// 3. The browser polls wa_poll. Verified + mobile already linked to an email -> logged in.
//    First time: the guest confirms their email once with the normal email code (wa_finish), then the mobile is linked.
// Free at any volume: inbound WhatsApp messages cost nothing and no message is sent.
import type { D1Like, Env } from './env';
import { readCookie } from './session';

const COOKIE = 'ov_wa';
const CODE_TTL = 10 * 60; // seconds to send the code
const VERIFIED_TTL = 15 * 60; // seconds to finish after WhatsApp confirmed

const TABLES = [
  `CREATE TABLE IF NOT EXISTS wa_login (token TEXT PRIMARY KEY, mobile TEXT NOT NULL, code TEXT NOT NULL, created INTEGER NOT NULL, verified INTEGER NOT NULL DEFAULT 0, wa_from TEXT, used INTEGER NOT NULL DEFAULT 0, ip TEXT)`,
  `CREATE INDEX IF NOT EXISTS wa_login_code ON wa_login(code)`,
  `CREATE INDEX IF NOT EXISTS wa_login_mobile ON wa_login(mobile)`,
  `CREATE TABLE IF NOT EXISTS wa_accounts (mobile TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT, linked_at TEXT)`,
];

/** On when a number is set and either Meta's webhook (own number) or ClickUrTrip's forward (shared number) can reach us. */
export const waLoginOn = (env: Env) => !!(env.OLA_WA_NUMBER && env.ADMIN_DB && ((env.WA_APP_SECRET && env.WA_VERIFY_TOKEN) || env.WA_FORWARD_SECRET));

async function db(env: Env): Promise<D1Like> {
  if (!env.ADMIN_DB) throw new Error('Database (ADMIN_DB) is not set up.');
  for (const t of TABLES) await env.ADMIN_DB.prepare(t).run();
  return env.ADMIN_DB;
}

const nowS = () => Math.floor(Date.now() / 1000);
const digits = (s: string) => s.replace(/\D/g, '');
/** International digits: "+971 50 123 4567", "00971…", "050 123 4567" (UAE) -> "971501234567". */
export function normalMobile(raw: string): string {
  let d = digits(raw);
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0') && d.length === 10) d = `971${d.slice(1)}`;
  return d.length >= 9 && d.length <= 15 ? d : '';
}
const sameNumber = (a: string, b: string) => !!a && !!b && (a === b || a.slice(-9) === b.slice(-9));

const randomHex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

// ---------- 1. Start ----------

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const newCode = () => `OLA-${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => ALPHABET[b % ALPHABET.length]).join('')}`;
const CODE_RE = /OLA-[A-Z0-9]{6}/;

export async function waStart(env: Env, mobileRaw: string, secure: boolean, ip: string) {
  const mobile = normalMobile(mobileRaw);
  if (!mobile) return { error: 'Please enter your mobile number with the country code, for example +971 50 123 4567.' } as const;
  const d = await db(env);
  const since = nowS() - 10 * 60;
  const perNumber = await d.prepare('SELECT COUNT(*) AS n, MAX(created) AS last FROM wa_login WHERE mobile = ? AND created >= ?').bind(mobile, since).first<{ n: number; last: number | null }>();
  const perIp = ip ? await d.prepare('SELECT COUNT(*) AS n FROM wa_login WHERE ip = ? AND created >= ?').bind(ip, since).first<{ n: number }>() : null;
  if ((perNumber?.last && nowS() - perNumber.last < 20) || (perNumber?.n ?? 0) >= 4 || (perIp?.n ?? 0) >= 8)
    return { error: 'Too many codes asked for. Please wait a few minutes and try again.' } as const;
  await d.prepare('DELETE FROM wa_login WHERE created < ?').bind(nowS() - 24 * 3600).run();
  const code = newCode();
  const token = randomHex(24);
  await d.prepare('INSERT INTO wa_login (token, mobile, code, created, ip) VALUES (?, ?, ?, ?, ?)').bind(token, mobile, code, nowS(), ip || null).run();
  return {
    code,
    expiresIn: CODE_TTL,
    link: `https://wa.me/${digits(env.OLA_WA_NUMBER ?? '')}?text=${encodeURIComponent(code)}`,
    cookie: `${COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${CODE_TTL + VERIFIED_TTL}${secure ? '; Secure' : ''}`,
  } as const;
}

export const clearWaCookie = () => `${COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0`;

// ---------- 2. Meta webhook ----------

async function validSignature(env: Env, body: string, header: string | null) {
  if (!header?.startsWith('sha256=')) return false;
  if (!env.WA_APP_SECRET) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.WA_APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  const got = header.slice(7).toLowerCase();
  if (got.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

type WaMessage = { from?: string; type?: string; text?: { body?: string }; button?: { text?: string } };

export async function waWebhook(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === 'GET') {
    // Meta's one-time check when the webhook is saved.
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && !!env.WA_VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.WA_VERIFY_TOKEN;
    return new Response(ok ? url.searchParams.get('hub.challenge') ?? '' : 'Forbidden', { status: ok ? 200 : 403 });
  }
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const body = await request.text();
  if (!(await validSignature(env, body, request.headers.get('x-hub-signature-256')))) return new Response('Bad signature', { status: 401 });
  let data: { entry?: { changes?: { value?: { messages?: WaMessage[] } }[] }[] } = {};
  try {
    data = JSON.parse(body);
  } catch {
    return new Response('ok');
  }
  const messages = (data.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.messages ?? []));
  if (!messages.length) return new Response('ok'); // delivery receipts etc.
  for (const m of messages) await confirmCode(env, m.from ?? '', m.text?.body ?? m.button?.text ?? '');
  return new Response('ok');
}

/** A code arrived from a WhatsApp number: verified only if the code is fresh AND it came from the number the guest typed. */
async function confirmCode(env: Env, fromRaw: string, text: string) {
  const from = digits(fromRaw);
  const code = text.toUpperCase().match(CODE_RE)?.[0];
  if (!from || !code) return false;
  const d = await db(env);
  const rows = await d
    .prepare('SELECT token, mobile FROM wa_login WHERE code = ? AND verified = 0 AND created >= ?')
    .bind(code, nowS() - CODE_TTL)
    .all<{ token: string; mobile: string }>();
  const hit = rows.results.find((r) => sameNumber(r.mobile, from));
  if (hit) await d.prepare('UPDATE wa_login SET verified = ?, wa_from = ? WHERE token = ? AND verified = 0').bind(nowS(), from, hit.token).run();
  return !!hit;
}

/** Shared-number option: ClickUrTrip's WhatsApp webhook forwards OLA- messages as { from, text } with our secret. */
export async function waForward(request: Request, env: Env): Promise<Response> {
  if (!env.WA_FORWARD_SECRET || request.headers.get('authorization') !== `Bearer ${env.WA_FORWARD_SECRET}`) return new Response('Unauthorized', { status: 401 });
  let p: { from?: string; text?: string; code?: string } = {};
  try {
    p = await request.json();
  } catch {
    /* empty */
  }
  const ok = await confirmCode(env, String(p.from ?? ''), String(p.text ?? p.code ?? ''));
  return new Response(JSON.stringify({ ok }), { headers: { 'content-type': 'application/json' } });
}

// ---------- 3. Poll and finish ----------

export type WaState =
  | { state: 'none' }
  | { state: 'waiting' }
  | { state: 'expired' }
  | { state: 'verified'; mobile: string; email?: string; name?: string };

export async function waState(env: Env, request: Request): Promise<WaState> {
  const token = readCookie(request, COOKIE);
  if (!token) return { state: 'none' };
  const d = await db(env);
  const row = await d.prepare('SELECT * FROM wa_login WHERE token = ?').bind(token).first<{ created: number; verified: number; wa_from: string | null; used: number }>();
  if (!row || row.used) return { state: 'none' };
  if (!row.verified) return nowS() - row.created > CODE_TTL ? { state: 'expired' } : { state: 'waiting' };
  if (nowS() - row.verified > VERIFIED_TTL) return { state: 'expired' };
  const mobile = row.wa_from ?? '';
  const acc = await d.prepare('SELECT email, name FROM wa_accounts WHERE mobile = ?').bind(mobile).first<{ email: string; name: string | null }>();
  return { state: 'verified', mobile, email: acc?.email, name: acc?.name ?? undefined };
}

/**
 * Uses up the attempt (once only: a replayed poll can't log in twice) and, on first login, links the mobile to the
 * email-confirmed account. False when the attempt was already used.
 */
export async function waDone(env: Env, request: Request, link?: { mobile: string; email: string; name?: string }) {
  const d = await db(env);
  const token = readCookie(request, COOKIE);
  if (!token) return false;
  const r = (await d.prepare('UPDATE wa_login SET used = 1 WHERE token = ? AND used = 0 AND verified > 0').bind(token).run()) as { meta?: { changes?: number } };
  if (r?.meta?.changes === 0) return false;
  if (link)
    await d
      .prepare('INSERT INTO wa_accounts (mobile, email, name, linked_at) VALUES (?, ?, ?, ?) ON CONFLICT(mobile) DO UPDATE SET email = excluded.email, name = excluded.name, linked_at = excluded.linked_at')
      .bind(link.mobile, link.email, link.name ?? null, new Date().toISOString())
      .run();
  return true;
}
