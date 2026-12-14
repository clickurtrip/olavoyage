// Login without passwords:
// - Email code (sent by the Worker through ZeptoMail).
// - WhatsApp (phones first): the guest sends a code to our WhatsApp number; first time they also confirm their email once.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mail, MessageCircle } from 'lucide-react';
import type { User } from '@shared/types';
import { api, ApiError } from '@/lib/api';
import { setUserEmail, track } from '@/lib/track';
import { Btn, Field, inputClass } from './ui';

/** WhatsApp login: on for everyone, or (testing) only in browsers that opened a page with ?wa_test=1 (?wa_test=0 turns it off). */
function waOn(): boolean {
  if (typeof window === 'undefined') return false;
  const ov = (window as unknown as { __OV?: { waLogin?: boolean; waTesters?: boolean } }).__OV;
  if (ov?.waLogin) return true;
  if (!ov?.waTesters) return false;
  try {
    const q = new URLSearchParams(window.location.search).get('wa_test');
    if (q === '1') localStorage.setItem('ov_wa_test', '1');
    if (q === '0') localStorage.removeItem('ov_wa_test');
    return localStorage.getItem('ov_wa_test') === '1';
  } catch {
    return false;
  }
}
const isPhone = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export function OtpLogin(props: { onDone: (u: User) => void; title?: string; sub?: string }) {
  const [mode, setMode] = useState<'wa' | 'email'>(() => (waOn() && isPhone() ? 'wa' : 'email'));
  if (mode === 'wa') return <WhatsAppLogin onDone={props.onDone} title={props.title} onEmail={() => setMode('email')} />;
  return <EmailLogin {...props} onWhatsApp={waOn() ? () => setMode('wa') : undefined} />;
}

function EmailLogin({ onDone, onWhatsApp, title = 'Log in with your email', sub = "We'll email you a 6-digit code. No password needed." }: { onDone: (u: User) => void; onWhatsApp?: () => void; title?: string; sub?: string }) {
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
        {!sent && onWhatsApp && <button type="button" onClick={onWhatsApp} className="text-sm font-semibold text-lime-d underline">Log in with WhatsApp instead</button>}
      </div>
    </form>
  );
}

const err$ = (x: unknown, d: string) => (x instanceof ApiError ? x.message : d);

function WhatsAppLogin({ onDone, onEmail, title }: { onDone: (u: User) => void; onEmail: () => void; title?: string }) {
  const [step, setStep] = useState<'mobile' | 'send' | 'email' | 'emailCode'>('mobile');
  const [mobile, setMobile] = useState('');
  const [link, setLink] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const started = useRef(0);
  const ttl = useRef(600);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (step !== 'send') return;
    const tick = () => setLeft(Math.max(0, Math.round(ttl.current - (Date.now() - started.current) / 1000)));
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [step]);

  const finish = (user: User) => {
    track('login', { method: 'whatsapp' });
    setUserEmail(user.email);
    onDone(user);
  };

  // While waiting for the WhatsApp message: check every few seconds, and at once when the guest comes back to this tab.
  useEffect(() => {
    if (step !== 'send') return;
    let stop = false;
    const poll = async () => {
      if (stop) return;
      if (Date.now() - started.current > (ttl.current + 30) * 1000) {
        setErr('The code has expired. Please ask for a new one.');
        setStep('mobile');
        return;
      }
      try {
        const r = await api.waPoll();
        if (stop) return;
        if (r.user) return finish(r.user);
        if (r.state === 'need_email') return setStep('email');
        if (r.state === 'expired' || r.state === 'none') {
          setErr('The code has expired. Please ask for a new one.');
          return setStep('mobile');
        }
      } catch {
        /* try again on the next tick */
      }
    };
    const t = window.setInterval(() => void poll(), 3000);
    const onVisible = () => document.visibilityState === 'visible' && void poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop = true;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [step]);

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const r = await api.waStart(mobile.trim());
      setLink(r.link);
      setCode(r.code);
      ttl.current = r.expiresIn || 600;
      started.current = Date.now();
      setStep('send');
    } catch (x) {
      setErr(err$(x, 'Could not start WhatsApp login.'));
    } finally {
      setBusy(false);
    }
  };
  const sendEmailCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api.otpSend(email.trim());
      setStep('emailCode');
    } catch (x) {
      setErr(err$(x, 'Could not send the code.'));
    } finally {
      setBusy(false);
    }
  };
  const confirmEmail = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      finish((await api.waFinish(email.trim(), emailCode.trim(), name.trim())).user);
    } catch (x) {
      setErr(err$(x, 'That code is not right.'));
    } finally {
      setBusy(false);
    }
  };

  const heading = (
    <div>
      <h2 className="text-[19px] font-extrabold">{title ?? 'Log in with WhatsApp'}</h2>
      <p className="text-sm text-muted">
        {step === 'mobile' && 'No password and no code to type: you send us a short message on WhatsApp and you are in.'}
        {step === 'send' && <>Tap the button, then press <b className="text-ink">Send</b> in WhatsApp without changing the message. Then come back here.</>}
        {step === 'email' && 'WhatsApp confirmed. First time only: where should we send your vouchers and invoices?'}
        {step === 'emailCode' && <>We sent a 6-digit code to <b className="text-ink">{email}</b>. It works for 10 minutes.</>}
      </p>
    </div>
  );
  const alert = err && <p role="alert" className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{err}</p>;
  const useEmail = <button type="button" onClick={onEmail} className="text-sm text-muted underline">Use email instead</button>;

  if (step === 'mobile')
    return (
      <form onSubmit={start} className="flex flex-col gap-3">
        {heading}
        <Field label="Mobile number with WhatsApp">
          <input type="tel" required autoComplete="tel" inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="+971 50 123 4567" className={inputClass} />
        </Field>
        {alert}
        <div className="flex flex-wrap items-center gap-3">
          <Btn type="submit" disabled={busy}><MessageCircle className="size-[18px]" />{busy ? 'Please wait…' : 'Continue'}</Btn>
          {useEmail}
        </div>
      </form>
    );
  if (step === 'send')
    return (
      <div className="flex flex-col gap-3">
        {heading}
        <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 py-3 text-[15px] font-bold text-white">
          <MessageCircle className="size-5" />Verify on WhatsApp
        </a>
        <p className="text-sm text-muted">
          Your code: <b className="tracking-[2px] text-ink">{code}</b> ·{' '}
          {left > 0 ? <>waiting for your message ({Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')})</> : 'code expired'}
        </p>
        {left === 0 && <Btn type="button" onClick={() => { setStep('mobile'); setErr(''); }}>Get a new code</Btn>}
        {alert}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => { setStep('mobile'); setErr(''); }} className="text-sm text-muted underline">Change number</button>
          {useEmail}
        </div>
      </div>
    );
  if (step === 'email')
    return (
      <form onSubmit={sendEmailCode} className="flex flex-col gap-3">
        {heading}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Your name"><input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Aisha Rahman" className={inputClass} /></Field>
          <Field label="Email"><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputClass} /></Field>
        </div>
        {alert}
        <Btn type="submit" disabled={busy}><Mail className="size-[18px]" />Email me a code</Btn>
      </form>
    );
  return (
    <form onSubmit={confirmEmail} className="flex flex-col gap-3">
      {heading}
      <Field label="6-digit code from your email">
        <input inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" className={`${inputClass} tracking-[4px]`} autoFocus />
      </Field>
      {alert}
      <div className="flex flex-wrap items-center gap-3">
        <Btn type="submit" disabled={busy}>Log in</Btn>
        <button type="button" onClick={() => setStep('email')} className="text-sm text-muted underline">Change email</button>
      </div>
    </form>
  );
}
