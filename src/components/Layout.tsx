import { GoogleRatingBadge } from './GoogleReviews';
import { useEffect, useState, type ReactNode } from 'react';
import { ChatWidget } from './ChatWidget';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Car, ChevronDown, Gift, Globe, Lock, Menu, MessageCircle, PawPrint, Search, ShoppingCart, Sun, Ticket, User, X } from 'lucide-react';
import { BUSINESS } from '@/lib/business';
import { openChat } from './ChatWidget';
import { useCart } from '@/lib/cart';
import { CURRENCIES, useCurrency } from '@/lib/currency';
import { cn, whoName } from '@/lib/utils';

const CATS = [
  { to: '/things-to-do', label: 'Things to do', icon: Ticket },
  { to: '/transfers', label: 'Transfers', icon: Car },
  { to: '/holiday-packages', label: 'Holiday packages', icon: Sun },
  { to: '/things-to-do/masai-mara', label: 'Kenya safaris', icon: PawPrint },
  { to: '/things-to-do?deals=1', label: 'Deals', icon: Gift },
];

function CurrencySelect() {
  const { code, setCode } = useCurrency();
  return (
    <label className="relative inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-white pr-3 pl-3 text-[13px] font-semibold text-ink2">
      <Globe className="size-4" aria-hidden />
      <span className="sr-only">Currency</span>
      <select value={code} onChange={(e) => setCode(e.target.value)} className="appearance-none border-0 bg-transparent pr-4 outline-none">
        {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 size-3.5" aria-hidden />
    </label>
  );
}

export function SiteHeader({ minimal }: { minimal?: boolean }) {
  const { items } = useCart();
  const { pathname, search } = useLocation();
  const [menu, setMenu] = useState(false);
  const [who, setWho] = useState('');
  useEffect(() => {
    setWho(whoName());
  }, [pathname]);
  useEffect(() => {
    setMenu(false);
  }, [pathname, search]);
  if (minimal)
    return (
      <header className="border-b border-line bg-white">
        <div className="wrap flex items-center justify-between py-3">
          <Link to="/" aria-label="Ola Voyage home"><img src="/images/logo.png" alt="Ola Voyage" width={146} height={40} className="h-10 w-auto" /></Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-2 text-[13px] font-semibold text-ink2"><Lock className="size-4" />Secure checkout</span>
        </div>
      </header>
    );
  return (
    <>
      <div className="bg-char px-4 py-2 text-center text-[13px] text-white">
        Winter in the UAE: <b className="text-lime">up to 25% off</b> desert safaris and cruises · use code <b className="text-lime">OLA10</b> at checkout
      </div>
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="wrap">
          <div className="flex items-center gap-4 py-3">
            <button type="button" className="grid size-10 place-items-center rounded-full bg-soft md:hidden" aria-label="Menu" onClick={() => setMenu(!menu)}>
              {menu ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <Link to="/" aria-label="Ola Voyage home" className="shrink-0"><img src="/images/logo.png" alt="Ola Voyage" width={146} height={40} className="h-9 w-auto sm:h-10" /></Link>
            <Link to="/things-to-do" className="hidden max-w-[440px] flex-1 items-center gap-2.5 rounded-full border border-line bg-soft px-4 py-2.5 text-sm text-muted lg:flex">
              <Search className="size-[18px]" />Search tours, transfers, packages
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => openChat()} className="hidden h-10 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-semibold text-ink2 xl:inline-flex">
                <MessageCircle className="size-4" />Chat with us
              </button>
              <div className="hidden sm:block"><CurrencySelect /></div>
              <Link to="/bookings" aria-label={who ? `My bookings (${who})` : 'Log in'} className="inline-flex h-10 items-center gap-2 rounded-full bg-soft px-2.5 text-[13px] font-semibold text-ink2">
                <User className="size-[18px]" /><span className="hidden sm:inline">{who || 'Log in'}</span>
              </Link>
              <Link to="/cart" aria-label={`Cart, ${items.length} items`} className="relative grid size-10 place-items-center rounded-full bg-soft text-ink2">
                <ShoppingCart className="size-[18px]" />
                {items.length > 0 && <span className="absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-lime px-1 text-[10px] font-bold text-lime-ink">{items.length}</span>}
              </Link>
            </div>
          </div>
          <nav aria-label="Categories" className={cn('no-scrollbar gap-2 overflow-x-auto pb-3 md:flex md:flex-row', menu ? 'flex flex-col' : 'hidden')}>
            {CATS.map((c) => (
              <NavLink key={c.label} to={c.to} end
                className={({ isActive }) => cn('inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap', isActive && !c.to.includes('?') ? 'bg-white text-ink shadow-[0_2px_10px_rgba(0,0,0,0.08)] outline outline-line' : 'bg-soft text-ink2 hover:text-ink')}>
                <c.icon className="size-[18px] text-lime-d" />{c.label}
              </NavLink>
            ))}
            {menu && <div className="pt-1 sm:hidden"><CurrencySelect /></div>}
          </nav>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-[#151a17] pt-12 pb-6 text-sm text-[#b4bdb7]">
      <div className="wrap">
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-[1.4fr_repeat(4,minmax(0,1fr))]">
          <div className="flex flex-col gap-3">
            <span className="inline-block self-start rounded-xl bg-white px-3 py-2"><img src="/images/logo.png" alt="Ola Voyage" width={124} height={34} className="h-[34px] w-auto" /></span>
            <p>{BUSINESS.legalName}, {BUSINESS.address}. Tours, transfers and holidays in the UAE and Kenya, run by our own teams on the ground.</p>
            <div className="flex flex-wrap gap-2">
              {['Visa', 'Mastercard', 'Apple Pay', 'Google Pay', 'Secured by Nomod'].map((x) => <span key={x} className="rounded-lg bg-[#232a26] px-2.5 py-1.5 text-xs font-semibold text-[#dde3df]">{x}</span>)}
            </div>
            <GoogleRatingBadge />
            <SocialLinks />
          </div>
          {([
            ['UAE', [['Dubai things to do', '/things-to-do/dubai'], ['Abu Dhabi tours', '/things-to-do/abu-dhabi'], ['Holiday packages', '/holiday-packages']]],
            ['Kenya', [['Masai Mara safaris', '/things-to-do/masai-mara'], ['Nairobi day trips', '/things-to-do/nairobi'], ['Nairobi airport transfer', '/transfers/nairobi-airport-to-nairobi-cbd']]],
            ['Transfers', [['Dubai Airport (DXB)', '/transfers/dubai-airport-to-dubai-marina'], ['Dubai to Abu Dhabi', '/transfers/dubai-to-abu-dhabi'], ['All transfers', '/transfers']]],
            ['Help', [['Contact us', '/contact'], ['My bookings', '/bookings'], ['Cancellation policy', '/cancellation-policy'], ['Terms', '/terms'], ['Privacy', '/privacy'], ['About', '/about']]],
          ] as [string, string[][]][]).map(([h, links]) => (
            <div key={h}>
              <h4 className="mb-3 font-display text-sm font-bold text-white">{h}</h4>
              <ul className="flex flex-col gap-2">{links.map(([l, to]) => <li key={l}><Link to={to} className="hover:text-white">{l}</Link></li>)}</ul>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap justify-between gap-3 border-t border-[#2a322d] pt-4 text-[12.5px]">
          <span>© {new Date().getFullYear()} {BUSINESS.legalName} · Prices include VAT</span>
          <span>{BUSINESS.email}</span>
        </div>
      </div>
    </footer>
  );
}

// Simple brand marks (24×24 paths) for the footer social links.
const SOCIAL: [RegExp, string, string][] = [
  [/instagram\./i, 'Instagram', 'M12 2.2c3.2 0 3.6 0 4.8.1 1.2.1 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1 .4 2.2.1 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 1.2-.2 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .4-2.2.4-1.3.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-1.2-.1-1.8-.2-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.4-1-.4-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.8c.1-1.2.2-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.4 2.2-.4C8.4 2.2 8.8 2.2 12 2.2zm0 4.7a5.1 5.1 0 1 0 0 10.2 5.1 5.1 0 0 0 0-10.2zm0 8.4a3.3 3.3 0 1 1 0-6.6 3.3 3.3 0 0 1 0 6.6zm5.3-9.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'],
  [/facebook\.|fb\.com/i, 'Facebook', 'M13.5 21.9v-7.9h2.7l.4-3.1h-3.1V8.9c0-.9.3-1.5 1.6-1.5h1.7V4.6c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1v2.3H7.6v3.1h2.8v7.9h3.1z'],
  [/linkedin\./i, 'LinkedIn', 'M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3V9.5zm6.5 0h3.8v1.6h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.1c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7V21h-4V9.5z'],
  [/youtube\.|youtu\.be/i, 'YouTube', 'M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12 31 31 0 0 0 1 16.8a3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.7 15V9l5.8 3-5.8 3z'],
  [/tiktok\./i, 'TikTok', 'M16.6 2h-3.3v13.4a2.9 2.9 0 1 1-2.1-2.8V9.2a6.2 6.2 0 1 0 5.4 6.2V8.6a7.6 7.6 0 0 0 4.4 1.4V6.7a4.4 4.4 0 0 1-4.4-4.4V2z'],
  [/(^|\/\/|\.)(x|twitter)\.com/i, 'X', 'M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z'],
  [/pinterest\./i, 'Pinterest', 'M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1.2-5s-.3-.6-.3-1.5c0-1.4.8-2.4 1.8-2.4.9 0 1.3.6 1.3 1.4 0 .8-.5 2.1-.8 3.3-.2 1 .5 1.8 1.5 1.8 1.8 0 3.2-1.9 3.2-4.7 0-2.5-1.8-4.2-4.3-4.2-2.9 0-4.6 2.2-4.6 4.4 0 .9.3 1.8.8 2.3l.1.3-.3 1.2c0 .2-.2.3-.4.2-1.3-.6-2.1-2.5-2.1-4 0-3.3 2.4-6.3 6.9-6.3 3.6 0 6.4 2.6 6.4 6 0 3.6-2.3 6.5-5.4 6.5-1.1 0-2.1-.6-2.4-1.2l-.7 2.5c-.2.9-.9 2.1-1.3 2.8A10 10 0 1 0 12 2z'],
];
function SocialLinks() {
  if (!BUSINESS.social.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {BUSINESS.social.map((u) => {
        const m = SOCIAL.find(([re]) => re.test(u));
        const label = m?.[1] ?? 'Website';
        return (
          <a key={u} href={u} target="_blank" rel="noopener noreferrer me" aria-label={`${BUSINESS.name} on ${label}`} title={label}
            className="grid h-9 w-9 place-items-center rounded-full bg-[#232a26] text-[#dde3df] transition hover:bg-[#b5cc22] hover:text-[#151a17]">
            {m ? <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d={m[2]} /></svg> : <Globe size={17} aria-hidden="true" />}
          </a>
        );
      })}
    </div>
  );
}

export function Layout({ children, minimal, soft, bar }: { children: ReactNode; minimal?: boolean; soft?: boolean; bar?: boolean }) {
  return (
    <div className={cn('flex min-h-screen flex-col', soft ? 'bg-soft' : 'bg-white')}>
      <SiteHeader minimal={minimal} />
      <main className="flex-grow">{children}</main>
      {!minimal && <SiteFooter />}
      <ChatWidget raised={bar} />
    </div>
  );
}
