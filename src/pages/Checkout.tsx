import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Lock, ShieldCheck, ShoppingCart, Trash2, TriangleAlert } from 'lucide-react';
import type { CartItem, CartPrice, GuestDetails, ItemGuest, User } from '@shared/types';
import { Layout } from '@/components/Layout';
import { OtpLogin } from '@/components/OtpLogin';
import { PickupPicker, usesPicker } from '@/components/PickupPicker';
import { Btn, Field, Price, btnClass, inputClass } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { PARTNER_LINK_KEY, useCart } from '@/lib/cart';
import { track } from '@/lib/track';
import { cn, fmtDay, img, paxText } from '@/lib/utils';
import { useDebounced, useTitle } from '@/lib/useAsync';

const COUNTRIES = ['United Arab Emirates', 'United Kingdom', 'India', 'United States', 'Germany', 'France', 'Italy', 'Spain', 'Netherlands', 'Saudi Arabia', 'Kenya', 'Pakistan', 'Philippines', 'Russia', 'China', 'Australia', 'Canada', 'Other'];

/** Server re-pricing of the cart (never trusts the prices saved in the browser). */
function usePricedCart(items: CartItem[], coupon: string) {
  const [price, setPrice] = useState<CartPrice | null>(null);
  const [loading, setLoading] = useState(false);
  const key = useDebounced(JSON.stringify([items.map((i) => `${i.key}:${i.areaId ?? ''}`), coupon]), 200);
  useEffect(() => {
    if (!items.length) return void setPrice(null);
    let alive = true;
    setLoading(true);
    api.cartPrice(items, coupon).then((p) => alive && setPrice(p), () => alive && setPrice(null)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { price, loading };
}

function itemLine(i: CartItem) {
  if (i.kind === 'transfer') {
    const car = i.title.replace(/ (transfer|car with driver)$/, '');
    const extras = [i.bags ? `${i.bags} large bags` : '', i.childSeats ? `${i.childSeats} child seat${i.childSeats > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
    if (i.mode === 'hourly') return { title: `${i.hours === 5 ? 'Half-day' : 'Full-day'} car with driver · ${i.fromName}`, sub: [`${fmtDay(i.date)} · ${i.time}`, `${i.hours} h`, car, `${i.pax.adults} guests`, extras].filter(Boolean).join(' · ') };
    return {
      title: `${i.fromName} → ${i.toName}`,
      sub: [`${fmtDay(i.date)} · ${i.time}`, i.returnDate ? `return ${fmtDay(i.returnDate)} · ${i.returnTime}` : '', car, `${i.pax.adults} guests`, extras].filter(Boolean).join(' · '),
    };
  }
  if (i.kind === 'package') return { title: i.title, sub: `From ${fmtDay(i.date)} · ${i.optionName} · ${paxText(i.pax)}` };
  return { title: i.title, sub: [fmtDay(i.date), i.time, i.pickupTime ? `pickup ${i.pickupTime}` : '', i.returnTime ? `return ${i.returnTime}` : '', i.optionName, i.transferName, paxText(i.pax)].filter(Boolean).join(' · ') };
}

export function Summary({ items, price, loading, coupon, setCoupon, onRemove, children }: {
  items: CartItem[]; price: CartPrice | null; loading: boolean; coupon: string; setCoupon: (c: string) => void; onRemove?: (k: string) => void; children?: React.ReactNode;
}) {
  const [draft, setDraft] = useState(coupon);
  useEffect(() => setDraft(coupon), [coupon]);
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-white p-5 shadow-card">
      <h3 className="text-lg">Order summary</h3>
      {items.map((i) => {
        const p = price?.items.find((x) => x.key === i.key);
        const l = itemLine(i);
        return (
          <div key={i.key} className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-2.5">
            <img src={img(i.image)} alt="" className="size-16 rounded-xl object-cover" />
            <div className="min-w-0">
              <Link to={i.url} className="block text-[14.5px] leading-snug font-bold hover:underline">{l.title}</Link>
              <small className="mt-0.5 block text-[12.5px] text-muted">{l.sub}</small>
              {p?.error && <small className="mt-1 flex items-center gap-1 text-[12.5px] font-semibold text-sale"><TriangleAlert className="size-3.5" />{p.error}</small>}
            </div>
            <div className="flex flex-col items-end gap-1">
              <Price value={p?.price ?? i.shownPrice} className={cn('font-display text-[15px] font-extrabold whitespace-nowrap', p?.error && 'text-muted line-through')} />
              {onRemove && <button type="button" aria-label="Remove" onClick={() => onRemove(i.key)} className="text-muted hover:text-sale"><Trash2 className="size-4" /></button>}
            </div>
          </div>
        );
      })}
      <form onSubmit={(e) => { e.preventDefault(); setCoupon(draft.trim().toUpperCase()); }} className="flex gap-2">
        <Field label="Promo or partner code" className="flex-1"><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Code" className={`${inputClass} uppercase`} /></Field>
        <Btn type="submit" variant="line" size="sm" className="h-auto">{price?.couponApplied && price.couponApplied === draft.trim().toUpperCase() ? 'Applied' : 'Apply'}</Btn>
      </form>
      {price?.couponError && <p className="text-[13px] text-sale">{price.couponError}</p>}
      <div className={cn('flex flex-col gap-1.5 border-t border-dashed border-line pt-3 text-sm tabular-nums', loading && 'opacity-60')}>
        {price ? (
          <>
            <div className="flex justify-between"><span className="text-muted">Subtotal</span><Price value={{ amount: price.subtotal, currency: price.currency }} className="font-semibold" /></div>
            {price.discount > 0 && <div className="flex justify-between"><span className="text-muted">{price.partnerName ? `Partner discount (${price.partnerName})` : `Promo ${price.couponApplied}`}</span><span className="font-semibold text-lime-d">−<Price value={{ amount: price.discount, currency: price.currency }} /></span></div>}
            <div className="flex justify-between font-display text-lg font-extrabold"><span>Total</span><Price value={{ amount: price.total, currency: price.currency }} /></div>
            <small className="text-xs text-muted">Charged as {price.currency} {price.total.toLocaleString('en', { minimumFractionDigits: 2 })} · VAT {price.currency} {price.vat.toFixed(2)} included</small>
          </>
        ) : <span className="text-muted">Checking prices…</span>}
      </div>
      {children}
    </div>
  );
}

export function CartPage() {
  const cart = useCart();
  const { price, loading } = usePricedCart(cart.items, cart.coupon);
  const blocked = !!price?.items.some((p) => p.error);
  useTitle('Your cart · Ola Voyage');
  return (
    <Layout soft>
      <div className="wrap py-8">
        <h1 className="mb-6 text-[28px] font-extrabold">Your cart</h1>
        {!cart.items.length ? (
          <div className="flex flex-col items-center gap-3 rounded-[20px] bg-white p-10 text-center">
            <ShoppingCart className="size-10 text-muted" />
            <p className="font-semibold">Your cart is empty.</p>
            <Link to="/things-to-do" className={btnClass('lime')}>Find things to do</Link>
          </div>
        ) : (
          <div className="mx-auto max-w-[640px]">
            <Summary items={cart.items} price={price} loading={loading} coupon={cart.coupon} setCoupon={cart.setCoupon} onRemove={cart.remove}>
              {blocked && <p className="text-sm text-sale">Remove or change the items marked in red to continue.</p>}
              <Link to="/checkout" aria-disabled={blocked} className={cn(btnClass('lime', 'md', true), blocked && 'pointer-events-none opacity-50')}>Continue to checkout</Link>
              <Link to="/things-to-do" className="text-center text-sm font-semibold text-ink2 underline">Keep browsing</Link>
            </Summary>
          </div>
        )}
      </div>
    </Layout>
  );
}

export default function Checkout() {
  const nav = useNavigate();
  const cart = useCart();
  const { price, loading } = usePricedCart(cart.items, cart.coupon);
  const [user, setUser] = useState<User | null>(null);
  const [checked, setChecked] = useState(false);
  const [guest, setGuest] = useState<GuestDetails>({ firstName: '', lastName: '', mobile: '', country: '', requests: '', items: {} });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useTitle('Checkout · Ola Voyage');
  useEffect(() => {
    api.me().then(
      (u) => { setUser(u); prefill(u); },
      () => setUser(null),
    ).finally(() => setChecked(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (cart.items.length) track('begin_checkout', { value: cart.items.reduce((s, i) => s + i.shownPrice.amount, 0), currency: 'AED' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const prefill = (u: User) => {
    const [first, ...rest] = (u.name || '').split(' ');
    setGuest((g) => ({ ...g, firstName: g.firstName || first || '', lastName: g.lastName || rest.join(' '), mobile: g.mobile || u.mobile || '', country: g.country || u.country || '' }));
  };
  const needs = useMemo(() => price?.items.filter((p) => p.needs.length) ?? [], [price]);
  const blocked = !!price?.items.some((p) => p.error);
  const setItem = (key: string, k: 'flight' | 'pickup' | 'dropoff', v: string) => setGuest((g) => ({ ...g, items: { ...g.items, [key]: { ...g.items[key], [k]: v } } }));
  // The picker owns the whole pickup (place, area, map pin); keep the flight number.
  const setPickup = (key: string, v: ItemGuest) => setGuest((g) => ({ ...g, items: { ...g.items, [key]: { flight: g.items[key]?.flight, dropoff: g.items[key]?.dropoff, ...v } } }));

  const pay = async () => {
    setErr('');
    if (!guest.firstName.trim() || !guest.lastName.trim()) return setErr('Please enter the lead guest’s first and last name.');
    if (!/^\+?[0-9 ]{8,16}$/.test(guest.mobile.trim())) return setErr('Please enter a mobile number with country code, e.g. +971 50 123 4567.');
    for (const n of needs) {
      const v = guest.items[n.key] ?? {};
      const ci = cart.items.find((x) => x.key === n.key);
      if (n.needs.includes('pickup') && ci && usesPicker(ci)) {
        if (!(v.pickupId || v.pickupPlaceId) || v.pickupAreaId !== ci.areaId) return setErr(`Please choose your pickup hotel in ${ci.areaName} from the list.`);
      } else if (n.needs.includes('pickup') && !v.pickup?.trim()) return setErr('Please add the pickup hotel or address for each item.');
    }
    setBusy(true);
    try {
      let linkCode = '';
      try {
        linkCode = localStorage.getItem(PARTNER_LINK_KEY) ?? '';
      } catch {
        /* ignore */
      }
      const { booking } = await api.createBooking(cart.items, guest, cart.coupon, cart.coupon && cart.coupon === linkCode ? 'link' : 'code');
      track('add_payment_info', { value: booking.total.amount, currency: booking.total.currency });
      const link = await api.paymentLink(booking.id);
      if (link.paid) return nav(`/payment/return?booking=${encodeURIComponent(booking.id)}`);
      if (link.url) window.location.href = link.url;
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  if (!cart.items.length)
    return (
      <Layout minimal>
        <div className="wrap flex flex-col items-center gap-3 py-16 text-center">
          <p className="font-semibold">Your cart is empty.</p>
          <Link to="/bookings" className="text-sm font-semibold text-lime-d underline">See my bookings</Link>
          <Link to="/things-to-do" className={btnClass('lime')}>Find things to do</Link>
        </div>
      </Layout>
    );

  const step = !user ? 1 : 2;
  return (
    <Layout minimal>
      <div className="wrap">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line py-4 text-sm font-semibold text-muted">
          <span className="flex items-center gap-2"><i className="grid size-[26px] place-items-center rounded-full bg-lime text-xs not-italic text-lime-ink"><Check className="size-3.5" /></i>Cart</span>
          <span className="h-0.5 w-10 bg-line" />
          <span className={cn('flex items-center gap-2', step === 1 && 'text-ink')}><i className={cn('grid size-[26px] place-items-center rounded-full text-xs not-italic', step === 1 ? 'bg-char text-white' : 'bg-lime text-lime-ink')}>{step > 1 ? <Check className="size-3.5" /> : 1}</i>Log in</span>
          <span className="h-0.5 w-10 bg-line" />
          <span className={cn('flex items-center gap-2', step === 2 && 'text-ink')}><i className={cn('grid size-[26px] place-items-center rounded-full text-xs not-italic', step === 2 ? 'bg-char text-white' : 'bg-soft2')}>2</i>Details</span>
          <span className="h-0.5 w-10 bg-line" />
          <span className="flex items-center gap-2"><i className="grid size-[26px] place-items-center rounded-full bg-soft2 text-xs not-italic">3</i>Payment</span>
        </div>
        <div className="grid grid-cols-1 items-start gap-9 py-7 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex flex-col gap-4">
            {!checked ? null : !user ? (
              <div className="rounded-[18px] border border-line p-6"><OtpLogin title="Log in to book" sub="We'll email you a 6-digit code. Your vouchers and bookings are kept under this email." onDone={(u) => { setUser(u); prefill(u); }} /></div>
            ) : (
              <>
                <div className="flex flex-col gap-4 rounded-[18px] border border-line p-6">
                  <h2 className="text-[19px] font-extrabold">Lead guest</h2>
                  <p className="flex items-center gap-2 rounded-xl bg-lime-soft px-3 py-2 text-[13px] text-lime-d"><Check className="size-4" />Logged in as {user.email}. Vouchers go to this email.</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="First name (as on passport)"><input autoComplete="given-name" value={guest.firstName} onChange={(e) => setGuest({ ...guest, firstName: e.target.value })} className={inputClass} /></Field>
                    <Field label="Last name"><input autoComplete="family-name" value={guest.lastName} onChange={(e) => setGuest({ ...guest, lastName: e.target.value })} className={inputClass} /></Field>
                    <Field label="Mobile with WhatsApp"><input type="tel" autoComplete="tel" value={guest.mobile} onChange={(e) => setGuest({ ...guest, mobile: e.target.value })} placeholder="+971 50 123 4567" className={inputClass} /></Field>
                    <Field label="Country of residence">
                      <select value={guest.country} onChange={(e) => setGuest({ ...guest, country: e.target.value })} className={inputClass}>
                        <option value="">Select</option>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </Field>
                  </div>
                </div>
                {needs.length > 0 && (
                  <div className="flex flex-col gap-4 rounded-[18px] border border-line p-6">
                    <h2 className="text-[19px] font-extrabold">Pickup details</h2>
                    {needs.map((n) => {
                      const i = cart.items.find((x) => x.key === n.key);
                      if (!i) return null;
                      const l = itemLine(i);
                      return (
                        <div key={n.key} className="flex flex-col gap-3">
                          <div className="flex items-center gap-3 rounded-xl bg-soft p-2.5 text-[13.5px]"><img src={img(i.image)} alt="" className="size-12 rounded-[10px] object-cover" /><div><b className="block text-sm">{l.title}</b>{l.sub}</div></div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {n.needs.includes('flight') && <Field label={i.kind === 'package' ? 'Arrival flight (if booked)' : 'Flight number'}><input value={guest.items[n.key]?.flight ?? ''} onChange={(e) => setItem(n.key, 'flight', e.target.value.toUpperCase())} placeholder="EK 501" className={inputClass} /></Field>}
                            {n.needs.includes('pickup') && usesPicker(i) && <PickupPicker item={i} value={guest.items[n.key] ?? {}} onChange={(v) => setPickup(n.key, v)} />}
                            {n.needs.includes('pickup') && !usesPicker(i) && <Field label="Pickup hotel or address"><input value={guest.items[n.key]?.pickup ?? ''} onChange={(e) => setItem(n.key, 'pickup', e.target.value)} placeholder="Hotel name, area" className={inputClass} /></Field>}
                            {n.needs.includes('dropoff') && <Field label="Drop-off hotel or address"><input value={guest.items[n.key]?.dropoff ?? ''} onChange={(e) => setItem(n.key, 'dropoff', e.target.value)} placeholder={i.toName ?? 'Hotel name, area'} className={inputClass} /></Field>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <Field label="Special requests (optional)"><textarea rows={2} value={guest.requests} onChange={(e) => setGuest({ ...guest, requests: e.target.value })} placeholder="Child seat, vegetarian meal, wheelchair access…" className={inputClass} /></Field>
                <p className="text-xs text-muted">By paying you agree to our <Link to="/terms" className="underline">terms</Link> and the <Link to="/cancellation-policy" className="underline">cancellation policy</Link> of each item.</p>
              </>
            )}
          </div>
          <div className="lg:sticky lg:top-6">
            <Summary items={cart.items} price={price} loading={loading} coupon={cart.coupon} setCoupon={cart.setCoupon} onRemove={cart.remove}>
              {err && <p role="alert" className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{err}</p>}
              <Btn block disabled={!user || !price || blocked || busy || loading} onClick={() => void pay()}>
                <Lock className="size-[18px]" />{busy ? 'Opening secure payment…' : price ? <>Pay <Price value={{ amount: price.total, currency: price.currency }} /> securely</> : 'Pay securely'}
              </Btn>
              <div className="flex flex-wrap justify-center gap-2">{['Visa', 'Mastercard', 'Apple Pay', 'Google Pay'].map((x) => <span key={x} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-bold text-ink2">{x}</span>)}</div>
              <p className="flex items-center justify-center gap-2 text-[12.5px] text-muted"><ShieldCheck className="size-4" />Payment handled by Nomod. We never see your card.</p>
            </Summary>
          </div>
        </div>
      </div>
    </Layout>
  );
}
