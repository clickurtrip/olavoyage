// Email-code login (no passwords), same as VizaCafe: code sent by the Worker through ZeptoMail.
import { useEffect, useState, type FormEvent } from 'react';
import { Mail } from 'lucide-react';
import type { User } from '@shared/types';
import { api, ApiError } from '@/lib/api';
import { setUserEmail, track } from '@/lib/track';
import { Btn, Field, inputClass } from './ui';

export function OtpLogin({ onDone, title = 'Log in with your email', sub = "We'll email you a 6-digit code. No password needed." }: { onDone: (u: User) => void; title?: string; sub?: string }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const r = await api.otpSend(email.trim());
      setSent(true);
      setHint(r.hint ?? '');
      setWait(30);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Could not send the code.');
    } finally {
      setBusy(false);
    }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const { user } = await api.otpVerify(email.trim(), code.trim(), name.trim());
      track('login', { method: 'email_code' });
      setUserEmail(user.email);
      onDone(user);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'That code is not right.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={sent ? verify : send} className="flex flex-col gap-3">
      <div>
        <h2 className="text-[19px] font-extrabold">{title}</h2>
        <p className="text-sm text-muted">{sent ? <>We sent a code to <b className="text-ink">{email}</b>. It works for 10 minutes.</> : sub}</p>
      </div>
      {!sent ? (
        <Field label="Email">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputClass} />
        </Field>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="6-digit code">
            <input inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" className={`${inputClass} tracking-[4px]`} autoFocus />
          </Field>
          <Field label="Your name (first time only)">
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Aisha Rahman" className={inputClass} />
          </Field>
        </div>
      )}
      {hint && <p className="rounded-xl bg-lime-soft px-3 py-2 text-sm text-lime-d">{hint}</p>}
      {err && <p role="alert" className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{err}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Btn type="submit" disabled={busy}>{sent ? 'Log in' : <><Mail className="size-[18px]" />Email me a code</>}</Btn>
        {sent && (
          <button type="button" disabled={wait > 0 || busy} onClick={() => void send()} className="text-sm font-semibold text-lime-d underline disabled:text-muted disabled:no-underline">
            {wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
          </button>
        )}
        {sent && <button type="button" onClick={() => { setSent(false); setCode(''); }} className="text-sm text-muted underline">Change email</button>}
      </div>
    </form>
  );
}
