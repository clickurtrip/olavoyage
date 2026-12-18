// olavoyage.ae/admin: SEO and marketing panel (approved mockup, 26 Nov 2026).
// Own login (approved emails, code by email), separate from customers and from Bubble.
import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useTitle } from '@/lib/useAsync';
import { cn } from '@/lib/utils';
import { adminApi, Btn, Input } from './ui';
import { AiScreen, ChatsScreen, Dashboard, GlobalScreen, HistoryScreen, LeadsScreen, NotFoundScreen, ReviewsScreen, PartnersScreen, PageEdit, PagesScreen, RedirectsScreen, RobotsScreen, TrackingScreen, UsersScreen } from './screens';

export type Me = { email: string; role: 'owner' | 'marketing' };

function Login({ onIn }: { onIn: (m: Me) => void }) {
  useTitle('Sign in · Ola Voyage admin');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [wait, setWait] = useState(0);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);
  const sendCode = async () => {
    setBusy(true);
    setErr('');
    setNote('');
    try {
      await adminApi('login_send', { email });
      if (sent) setNote('New code sent. Only the newest code works.');
      setSent(true);
      setCode('');
      setWait(30);
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not send the code.');
    } finally {
      setBusy(false);
    }
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    void sendCode();
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      onIn(await adminApi<Me>('login_verify', { email, code }));
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'That code is not right.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid min-h-screen place-items-center bg-paper p-4">
      <form onSubmit={sent ? verify : send} className="flex w-full max-w-[420px] flex-col gap-4 rounded-[20px] border border-line bg-white p-7">
        <div>
          <p className="font-display m-0 text-[22px] font-extrabold">Ola Voyage admin</p>
          <p className="m-0 mt-1 text-sm text-muted">{sent ? `We sent a 6-digit code to ${email} if it's an approved team email.` : "Enter your work email. We'll send a 6-digit code."}</p>
        </div>
        {!sent ? (
          <Input type="email" required autoFocus placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        ) : (
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        )}
        {err && <p className="m-0 text-sm text-[#B42318]">{err}</p>}
        {note && <p className="m-0 text-sm text-green">{note}</p>}
        <Btn type="submit" disabled={busy}>
          {busy ? 'Please wait…' : sent ? 'Sign in' : 'Send code'}
        </Btn>
        {sent && (
          <>
            <p className="m-0 text-[13px] leading-relaxed text-muted">
              No email? It comes from <b>noreply@olavoyage.ae</b> and can take a minute. Check Spam or Promotions.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button type="button" disabled={wait > 0 || busy} onClick={() => void sendCode()} className="font-semibold text-green disabled:font-normal disabled:text-muted">
                {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
              </button>
              <button type="button" onClick={() => { setSent(false); setCode(''); setErr(''); setNote(''); }} className="text-muted hover:text-ink">
                Use another email
              </button>
            </div>
          </>
        )}
        <p className="m-0 text-xs text-muted">Only approved team emails can sign in. Too many wrong codes lock the email for a while.</p>
        <a href="/" className="text-center text-sm text-muted no-underline hover:text-ink">← Back to olavoyage.ae</a>
      </form>
    </div>
  );
}

const NAV = [
  { to: '', label: 'Dashboard', icon: '▦' },
  { to: 'global', label: 'Global settings', icon: '⚙' },
  { to: 'tracking', label: 'Tracking & consent', icon: '◎' },
  { to: 'pages', label: 'Pages', icon: '▤' },
  { to: 'redirects', label: 'Redirects', icon: '↪' },
  { to: '404', label: '404s', icon: '⚠' },
  { to: 'robots', label: 'Sitemap & robots', icon: '⌘' },
  { to: 'ai', label: 'AI search', icon: '✦' },
  { to: 'leads', label: 'Leads', icon: '◆' },
  { to: 'reviews', label: 'Reviews', icon: '★' },
  { to: 'partners', label: 'Partners', icon: '⚑' },
  { to: 'chats', label: 'Chats', icon: '✉' },
  { to: 'history', label: 'History', icon: '☰' },
  { to: 'users', label: 'Users', icon: '◉', owner: true },
];

export default function AdminApp() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    // The admin pages must never be indexed, even if a link leaks.
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex, nofollow';
    document.head.appendChild(m);
    adminApi<Me>('me').then(setMe, () => setMe(null));
    const out = () => setMe(null);
    window.addEventListener('vc-admin-logout', out);
    return () => {
      window.removeEventListener('vc-admin-logout', out);
      m.remove();
    };
  }, []);
  if (me === undefined) return <p className="p-6 text-sm text-muted">Loading…</p>;
  if (!me) return <Login onIn={setMe} />;
  const logout = async () => {
    await adminApi('logout', {}).catch(() => undefined);
    setMe(null);
    navigate('/admin');
  };
  return (
    <div className="min-h-screen bg-paper text-ink md:grid md:grid-cols-[224px_1fr]">
      <aside className={cn('flex-col gap-0.5 bg-[#0f3d33] px-3 py-4 text-[#d5e8e1] md:sticky md:top-0 md:flex md:h-screen', menu ? 'flex' : 'hidden')}>
        <div className="px-2.5 pb-4">
          <p className="font-display m-0 text-xl font-extrabold text-white">Ola Voyage</p>
          <p className="m-0 text-[11px] font-medium tracking-[0.08em] text-[#9fc4b8] uppercase">Admin</p>
        </div>
        {NAV.filter((n) => !n.owner || me.role === 'owner').map((n) => (
          <NavLink
            key={n.to}
            end={n.to === ''}
            to={`/admin${n.to ? `/${n.to}` : ''}`}
            onClick={() => setMenu(false)}
            className={({ isActive }) => cn('flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[14px] no-underline', isActive ? 'bg-green-soft font-bold text-green-dark' : 'text-[#d5e8e1] hover:bg-white/10 hover:text-white')}
          >
            <span aria-hidden="true" className="w-4 text-center">{n.icon}</span>
            {n.label}
          </NavLink>
        ))}
        <div className="mt-auto border-t border-[#1f5a4c] px-2.5 pt-3 text-[12.5px] text-[#9fc4b8]">
          <strong className="block truncate text-white">{me.email}</strong>
          {me.role === 'owner' ? 'Owner' : 'Marketing'} ·{' '}
          <button type="button" onClick={() => void logout()} className="text-[#9fc4b8] underline-offset-2 hover:text-white hover:underline">
            Log out
          </button>
          <a href="/" target="_blank" rel="noreferrer" className="mt-1 block text-[#9fc4b8] no-underline hover:text-white">View site ↗</a>
        </div>
      </aside>
      <div className="min-w-0">
        <div className="flex items-center justify-between border-b border-line bg-white px-4 py-3 md:hidden">
          <span className="font-display font-extrabold">Ola Voyage admin</span>
          <button type="button" onClick={() => setMenu((m) => !m)} className="rounded-full border border-line px-3 py-1 text-sm">
            {menu ? 'Close' : 'Menu'}
          </button>
        </div>
        <main className="mx-auto flex max-w-[1180px] flex-col gap-4 p-4 sm:p-6">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="global" element={<GlobalScreen />} />
            <Route path="tracking" element={<TrackingScreen />} />
            <Route path="pages" element={<PagesScreen />} />
            <Route path="pages/:key" element={<PageEdit />} />
            <Route path="redirects" element={<RedirectsScreen />} />
            <Route path="404" element={<NotFoundScreen />} />
            <Route path="robots" element={<RobotsScreen />} />
            <Route path="ai" element={<AiScreen />} />
            <Route path="leads" element={<LeadsScreen />} />
            <Route path="reviews" element={<ReviewsScreen />} />
            <Route path="partners" element={<PartnersScreen me={me} />} />
            <Route path="chats" element={<ChatsScreen />} />
            <Route path="history" element={<HistoryScreen />} />
            {me.role === 'owner' && <Route path="users" element={<UsersScreen me={me} />} />}
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
