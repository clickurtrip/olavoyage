// Signed, httpOnly session cookie: the Bubble user id plus the customer's basic profile,
// so pages don't need to ask Bubble who is logged in.
// Format: base64url(payloadJSON).base64url(HMAC-SHA256(payload))
import type { Env } from './env';

const COOKIE = 'ov_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type Profile = { name: string; email: string; mobile?: string; city?: string };
export type Session = { uid: string; exp: number; p?: Profile };

const enc = new TextEncoder();
const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function secret(env: Env) {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  // Only acceptable while running on mock data locally.
  return 'dev-only-insecure-session-secret';
}

export async function sign(env: Env, data: string) {
  return b64url(await crypto.subtle.sign('HMAC', await key(env), enc.encode(data)));
}

export async function verifySig(env: Env, data: string, sig: string) {
  try {
    return await crypto.subtle.verify('HMAC', await key(env), fromB64url(sig), enc.encode(data));
  } catch {
    return false;
  }
}

export const readCookie = (request: Request, name: string) =>
  request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

export { b64url, fromB64url };

async function key(env: Env) {
  return crypto.subtle.importKey('raw', enc.encode(secret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function createSessionCookie(env: Env, uid: string, secure: boolean, profile?: Profile) {
  const payload = b64url(enc.encode(JSON.stringify({ uid, exp: Math.floor(Date.now() / 1000) + MAX_AGE, p: profile })));
  const sig = b64url(await crypto.subtle.sign('HMAC', await key(env), enc.encode(payload)));
  return `${COOKIE}=${payload}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`;
}

export const clearSessionCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

/**
 * A small readable cookie with only the customer's first name, so the header can show
 * "logged in" without an API call. It grants nothing: every request is checked with the session cookie.
 */
export const whoCookie = (name: string, secure: boolean) =>
  `ov_who=${encodeURIComponent((name.trim().split(/\s+/)[0] || 'You').slice(0, 30))}; Path=/; SameSite=Lax; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`;
export const clearWhoCookie = () => 'ov_who=; Path=/; SameSite=Lax; Max-Age=0';

export async function readSession(env: Env, request: Request): Promise<Session | null> {
  const raw = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await key(env), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const session = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as Session;
    return session.exp > Date.now() / 1000 ? session : null;
  } catch {
    return null;
  }
}
