import { useEffect, useState, type ReactNode } from 'react';
import { ChatWidget } from './ChatWidget';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Car, ChevronDown, Gift, Globe, Lock, Menu, MessageCircle, PawPrint, Search, ShoppingCart, Sun, Ticket, User, X } from 'lucide-react';
import { BUSINESS, waLink } from '@/lib/business';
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
              <a href={waLink('Hi Ola Voyage, I have a question.')} target="_blank" rel="noreferrer" className="hidden h-10 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-semibold text-ink2 xl:inline-flex">
                <MessageCircle className="size-4" />24/7 WhatsApp
              </a>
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
          <span>{BUSINESS.email} · {BUSINESS.phoneDisplay}</span>
        </div>
      </div>
    </footer>
  );
}

export function Layout({ children, minimal, soft, bar }: { children: ReactNode; minimal?: boolean; soft?: boolean; bar?: boolean }) {
  return (
    <div className={cn('flex min-h-screen flex-col', soft ? 'bg-soft' : 'bg-white')}>
      <SiteHeader minimal={minimal} />
      <main className="flex-grow">{children}</main>
      {!minimal && <SiteFooter />}
      <ChatWidget raised={bar} />
      <a href={waLink()} target="_blank" rel="noreferrer" aria-label="WhatsApp us" className={cn('fixed right-4 bottom-4 z-40 grid size-14 place-items-center rounded-full bg-[#25D366] text-white shadow-pop print:hidden', bar && 'max-lg:bottom-[88px]')}>
        <MessageCircle className="size-7" />
      </a>
    </div>
  );
}
