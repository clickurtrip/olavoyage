// Email login codes, handled entirely on Cloudflare (no Bubble call).
// The code is never stored: the browser gets a sealed cookie holding the email, expiry and an
// HMAC of the code. A Cache API counter limits wrong tries and resends per email.
import type { Env } from './env';
import { b64url, fromB64url, readCookie, sign, verifySig } from './session';

const COOKIE = 'ov_otp';
const TTL = 10 * 60; // seconds a code stays valid
const MAX_TRIES = 5;
const RESEND_GAP = 30; // seconds between sends to the same email

const enc = new TextEncoder();
type Challenge = { e: string; x: number; h: string };

const cache = () => (typeof caches !== 'undefined' ? (caches as unknown as { default: Cache }).default : null);
const counterKey = (kind: string, email: string) => `https://otp.olavoyage.internal/${kind}/${encodeURIComponent(email)}`;

async function readCounter(kind: string, email: string) {
  const c = cache();
  const hit = c ? await c.match(counterKey(kind, email)) : undefined;
  return hit ? Number(await hit.text()) || 0 : 0;
}

async function writeCounter(kind: string, email: string, value: number, ttl: number) {
  const c = cache();
  if (!c) return;
  await c.put(counterKey(kind, email), new Response(String(value), { headers: { 'cache-control': `max-age=${ttl}` } }));
}



export async function canSend(email: string) {
  return (await readCounter('sent', email)) === 0;
}

/** New code + the cookie that seals it. */
export async function createChallenge(env: Env, email: string, secure: boolean) {
  const digits = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  const code = String(digits).padStart(6, "0");
  const exp = Math.floor(Date.now() / 1000) + TTL;
  const h = await sign(env, `otp|${email}|${exp}|${code}`);
  const payload = b64url(enc.encode(JSON.stringify({ e: email, x: exp, h } satisfies Challenge)));
  const sig = await sign(env, payload);
  await writeCounter('sent', email, 1, RESEND_GAP);
  await writeCounter('tries', email, 0, TTL);
  return {
    code,
    cookie: `${COOKIE}=${payload}.${sig}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${TTL}${secure ? '; Secure' : ''}`,
  };
}

export const clearChallengeCookie = () => `${COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0`;

export type VerifyResult = 'ok' | 'no_code' | 'expired' | 'wrong' | 'locked';

export async function verifyChallenge(env: Env, request: Request, email: string, code: string): Promise<VerifyResult> {
  const raw = readCookie(request, COOKIE);
  if (!raw) return 'no_code';
  const [payload, sig] = raw.split('.');
  if (!payload || !sig || !(await verifySig(env, payload, sig))) return 'no_code';
  let ch: Challenge;
  try {
    ch = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as Challenge;
  } catch {
    return 'no_code';
  }
  if (ch.e !== email) return 'no_code';
  if (ch.x < Date.now() / 1000) return 'expired';
  const tries = await readCounter('tries', email);
  if (tries >= MAX_TRIES) return 'locked';
  const ok = await verifySig(env, `otp|${email}|${ch.x}|${code}`, ch.h);
  if (!ok) {
    await writeCounter('tries', email, tries + 1, TTL);
    return tries + 1 >= MAX_TRIES ? 'locked' : 'wrong';
  }
  await writeCounter('tries', email, MAX_TRIES, TTL); // a code works only once
  return 'ok';
}
