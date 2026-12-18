import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Car, CircleCheck, Clock, Download, LogOut, MapPin, MessageCircle, Phone, TriangleAlert, User as UserIcon } from 'lucide-react';
import type { Booking, BookingItem, User } from '@shared/types';
import { Layout } from '@/components/Layout';
import { OtpLogin } from '@/components/OtpLogin';
import { ReviewPrompt } from '@/components/ReviewPrompt';
import { Btn, ErrorBox, Pill, Price, Skeleton, btnClass } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { BUSINESS } from '@/lib/business';
import { openChat } from '@/components/ChatWidget';
import { useCart } from '@/lib/cart';
import { trackPurchaseOnce } from '@/lib/track';
import { cn, fmtDateTime, fmtDay, fmtFull, fmtLong, img } from '@/lib/utils';
import { useAsync, useTitle } from '@/lib/useAsync';

const STATUS: Record<Booking['status'], [string, 'green' | 'warn' | 'soft' | 'sale']> = {
  pending_payment: ['Waiting for payment', 'warn'],
  confirmed: ['Confirmed', 'green'],
  on_request: ['Being confirmed', 'warn'],
  completed: ['Completed', 'soft'],
  cancelled: ['Cancelled', 'soft'],
};
const ITEM_STATUS: Record<BookingItem['status'], [string, 'green' | 'warn' | 'soft']> = {
  confirmed: ['Confirmed', 'green'],
  on_request: ['Our team is confirming (within 24 h)', 'warn'],
  cancelled: ['Cancelled', 'soft'],
  completed: ['Completed', 'soft'],
};

/** Who is logged in; null = not logged in. */
export function useMe() {
  const [me, setMe] = useState<User | null | undefined>(undefined);
  useEffect(() => { api.me().then(setMe, () => setMe(null)); }, []);
  return [me, setMe] as const;
}

async function payNow(id: string, setErr: (s: string) => void) {
  try {
    const r = await api.paymentLink(id);
    if (r.paid) window.location.href = `/payment/return?booking=${encodeURIComponent(id)}`;
    else if (r.url) window.location.href = r.url;
  } catch (x) {
    setErr(x instanceof ApiError ? x.message : "We couldn't open the payment page.");
  }
}

export function BookingsList() {
  const [me, setMe] = useMe();
  const [tab, setTab] = useState<'upcoming' | 'past' | 'cancelled'>('upcoming');
  const list = useAsync(() => (me ? api.bookings() : Promise.resolve([] as Booking[])), [me?.id]);
  const [err, setErr] = useState('');
  useTitle('My bookings · Ola Voyage');
  const today = new Date().toISOString().slice(0, 10);
  const shown = (list.data ?? []).filter((b) => (tab === 'cancelled' ? b.status === 'cancelled' : b.status !== 'cancelled' && (tab === 'upcoming' ? b.lastDate >= today : b.lastDate < today)));
  return (
    <Layout soft>
      <div className="wrap max-w-[860px] py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-[28px] font-extrabold">My bookings</h1>
          {me && (
            <span className="flex items-center gap-3 text-sm text-muted">
              <UserIcon className="size-4" />{me.email}
              <button type="button" onClick={() => void api.logout().then(() => { setMe(null); window.location.href = '/'; })} className="inline-flex items-center gap-1 font-semibold text-ink2 underline"><LogOut className="size-4" />Log out</button>
            </span>
          )}
        </div>
        {me === undefined ? <Skeleton className="h-40" /> : !me ? (
          <div className="rounded-[20px] bg-white p-6"><OtpLogin title="Log in to see your bookings" sub="Use the email you booked with. We'll send you a 6-digit code." onDone={setMe} /></div>
        ) : (
          <>
            <ReviewPrompt />
            <div className="mb-4 flex gap-2">
              {(['upcoming', 'past', 'cancelled'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setTab(t)} className={cn('h-10 rounded-full px-4 text-sm font-semibold capitalize', tab === t ? 'bg-char text-white' : 'bg-white text-ink2')}>{t}</button>
              ))}
            </div>
            {err && <p className="mb-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{err}</p>}
            {list.error ? <ErrorBox message={list.error.message} onRetry={list.reload} /> : list.loading && !list.data ? <Skeleton className="h-40" /> : shown.length ? (
              <div className="flex flex-col gap-3">
                {shown.map((b) => {
                  const [label, tone] = STATUS[b.status];
                  return (
                    <div key={b.id} className="flex flex-col gap-3 rounded-[18px] bg-white p-4 sm:flex-row sm:items-center">
                      <div className="flex -space-x-3">{b.items.slice(0, 3).map((i) => <img key={i.id} src={img(i.image)} alt="" className="size-14 rounded-xl border-2 border-white object-cover" />)}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><b className="font-display">{b.id}</b><Pill tone={tone}>{label}</Pill></div>
                        <p className="truncate text-sm text-ink2">{b.items.map((i) => i.title).join(' · ')}</p>
                        <small className="text-[13px] text-muted">{fmtDay(b.firstDate)}{b.lastDate !== b.firstDate ? ` to ${fmtDay(b.lastDate)}` : ''} · <Price value={b.total} /></small>
                      </div>
                      <div className="flex gap-2">
                        {b.status === 'pending_payment' && <Btn size="sm" onClick={() => void payNow(b.id, setErr)}>Pay now</Btn>}
                        <Link to={`/bookings/${encodeURIComponent(b.id)}`} className={btnClass('line', 'sm')}>{b.paid ? 'Vouchers' : 'View'}</Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-[20px] bg-white p-10 text-center">
                <p className="font-semibold">No {tab} bookings.</p>
                <Link to="/things-to-do" className={btnClass('lime')}>Find things to do</Link>
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}

function VoucherCard({ b, i }: { b: Booking; i: BookingItem }) {
  const [label, tone] = ITEM_STATUS[i.status];
  return (
    <article className="overflow-hidden rounded-[18px] border border-line bg-white break-inside-avoid">
      <div className="flex items-center justify-between gap-3 bg-char px-4 py-3 text-white">
        <div className="min-w-0"><small className="text-[11px] tracking-wider text-white/70 uppercase">{i.voucher ? 'E-voucher' : i.kind}</small><b className="block truncate font-display">{i.title}</b></div>
        <img src="/images/logo.png" alt="Ola Voyage" className="h-7 rounded-md bg-white px-1.5 py-0.5" />
      </div>
      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid grid-cols-2 gap-3 text-[13.5px]">
          <div><small className="block text-xs text-muted">Date</small><b>{fmtFull(i.date)}</b></div>
          <div><small className="block text-xs text-muted">{i.kind === 'transfer' ? 'Pickup' : 'Time'}</small><b>{i.voucher?.pickupTime ?? i.time ?? 'On your voucher'}</b></div>
          <div className="col-span-2"><small className="block text-xs text-muted">Details</small><b className="font-medium">{i.summary}</b></div>
          {i.voucher?.pickupPlace && <div className="col-span-2"><small className="block text-xs text-muted">Pickup from</small><b className="inline-flex items-center gap-1"><MapPin className="size-4" />{i.voucher.pickupPlace}</b></div>}
          {i.voucher?.driverName && <div><small className="block text-xs text-muted">Driver</small><b>{i.voucher.driverName}</b></div>}
          {i.voucher?.vehicle && <div><small className="block text-xs text-muted">Car</small><b className="inline-flex items-center gap-1"><Car className="size-4" />{i.voucher.vehicle}</b></div>}
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <Pill tone={tone}>{label}</Pill>
          {i.voucher && <div className="rounded-xl border border-dashed border-line px-4 py-2 text-center"><small className="block text-[11px] text-muted">Booking ref</small><b className="font-display text-lg tracking-wide">{i.voucher.ref}</b></div>}
          <Price value={i.price} className="text-sm font-semibold text-muted" />
        </div>
      </div>
      {(i.voucher?.driverPhone || i.voucher?.notes || i.freeCancelUntil) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-dashed border-line px-4 py-3 text-[13px] text-ink2">
          {i.voucher?.notes && <span>{i.voucher.notes}</span>}
          {i.freeCancelUntil && <span className="inline-flex items-center gap-1 text-lime-d"><Clock className="size-4" />Free cancellation until {fmtDateTime(i.freeCancelUntil, i.country)}</span>}
          {i.voucher?.driverPhone && <a href={`https://wa.me/${i.voucher.driverPhone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className={btnClass('dark', 'sm') + ' ml-auto'}><MessageCircle className="size-4" />WhatsApp driver</a>}
        </div>
      )}
      <span className="hidden">{b.id}</span>
    </article>
  );
}

export function BookingPage() {
  const { id } = useParams();
  const [me, setMe] = useMe();
  const b = useAsync(() => (me ? api.booking(id!) : Promise.resolve(null)), [me?.id, id]);
  const [err, setErr] = useState('');
  const [cancelMsg, setCancelMsg] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  useTitle(`${id} · Ola Voyage`);
  const d = b.data;
  const cancel = async () => {
    try {
      const r = await api.cancelBooking(id!);
      setCancelMsg(r.message ?? (r.cancelled ? 'Your booking is cancelled.' : 'Request sent.'));
      setConfirmCancel(false);
      b.reload();
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Could not cancel.');
    }
  };
  return (
    <Layout soft>
      <div className="wrap max-w-[860px] py-8 print:max-w-none">
        <Link to="/bookings" className="text-sm font-semibold text-ink2 print:hidden">← My bookings</Link>
        {me === undefined ? <Skeleton className="mt-4 h-40" /> : !me ? (
          <div className="mt-4 rounded-[20px] bg-white p-6"><OtpLogin title="Log in to see this booking" onDone={setMe} /></div>
        ) : b.error ? <div className="mt-4"><ErrorBox message={b.error.message} onRetry={b.reload} /></div> : !d ? <Skeleton className="mt-4 h-60" /> : (
          <div className="mt-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-[20px] bg-white p-5">
              <div>
                <div className="flex flex-wrap items-center gap-2"><h1 className="text-[26px] font-extrabold">{d.id}</h1><Pill tone={STATUS[d.status][1]}>{STATUS[d.status][0]}</Pill></div>
                <p className="text-sm text-muted">Booked {fmtLong(d.createdAt)} · Lead guest {d.lead.name}</p>
                {d.discount && <p className="text-sm text-muted">Partner discount{d.partner ? ` (${d.partner.code})` : ''}: −<Price value={d.discount} /></p>}
                {d.payment && <p className="text-sm text-muted">Paid <Price value={{ amount: d.payment.amount, currency: d.payment.currency }} /> by {d.payment.method} · ref {d.payment.id}{d.invoiceNo ? ` · invoice ${d.invoiceNo}` : ''}</p>}
              </div>
              <div className="flex flex-wrap gap-2 print:hidden">
                {d.status === 'pending_payment' && <Btn onClick={() => void payNow(d.id, setErr)}>Pay <Price value={d.total} /></Btn>}
                {d.paid && <Link to={`/bookings/${encodeURIComponent(d.id)}/voucher`} className={btnClass('line')}><Download className="size-[18px]" />Vouchers</Link>}
                {d.paid && <Link to={`/bookings/${encodeURIComponent(d.id)}/invoice`} className={btnClass('line')}><Download className="size-[18px]" />Invoice</Link>}
              </div>
            </div>
            {d.status === 'pending_payment' && d.expiresAt && <p className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn"><TriangleAlert className="size-4" />Not paid yet. This booking is held until {fmtDateTime(d.expiresAt)}.</p>}
            {err && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{err}</p>}
            {cancelMsg && <p className="rounded-xl bg-lime-soft px-3 py-2 text-sm text-lime-d">{cancelMsg}</p>}
            {d.items.map((i) => <VoucherCard key={i.id} b={d} i={i} />)}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-white p-5 print:hidden">
              <div className="text-sm text-ink2"><b className="block text-ink">Need help or a change?</b>Chat with us or email {BUSINESS.bookingsEmail}, any time.</div>
              <div className="flex flex-wrap gap-2">
                <a href={`mailto:${BUSINESS.bookingsEmail}?subject=${encodeURIComponent(`Booking ${d.id}`)}`} className={btnClass('dark', 'sm')}><Phone className="size-4" />Email us</a>
                {d.status !== 'cancelled' && d.status !== 'completed' && (confirmCancel ? (
                  <span className="flex items-center gap-2 text-sm">Cancel {d.paid ? 'and request a refund' : 'this booking'}?
                    <Btn size="sm" variant="line" onClick={() => void cancel()}>Yes, cancel</Btn><Btn size="sm" variant="ghost" onClick={() => setConfirmCancel(false)}>No</Btn>
                  </span>
                ) : <Btn size="sm" variant="line" onClick={() => setConfirmCancel(true)}>Cancel booking</Btn>)}
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

export function PaymentReturn() {
  const [sp] = useSearchParams();
  const id = sp.get('booking') ?? '';
  const failed = sp.get('failed') === '1';
  const cart = useCart();
  const [state, setState] = useState<{ paid?: boolean; booking?: Booking; error?: string } | null>(null);
  const [err, setErr] = useState('');
  useTitle('Payment · Ola Voyage');
  useEffect(() => {
    if (!id) return;
    let tries = 0;
    let alive = true;
    const check = () =>
      api.verifyPayment(id).then((r) => {
        if (!alive) return;
        if (r.paid) {
          cart.clear();
          if (r.booking) trackPurchaseOnce(r.booking.id, r.booking.total.amount, { currency: r.booking.total.currency });
          setState({ paid: true, booking: r.booking });
        } else if (!failed && tries++ < 6) window.setTimeout(check, 2500);
        else setState({ paid: false });
      }, (e: Error) => alive && setState({ error: e.message }));
    void check();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <Layout minimal>
      <div className="wrap max-w-[640px] py-12">
        {!state ? (
          <div className="flex flex-col items-center gap-3 rounded-[20px] border border-line p-10 text-center"><Skeleton className="size-12 rounded-full" /><p className="font-semibold">Checking your payment…</p><p className="text-sm text-muted">This takes a few seconds. Please don't close this page.</p></div>
        ) : state.paid ? (
          <div className="flex flex-col gap-4 rounded-[20px] border border-line p-7">
            <CircleCheck className="size-12 text-lime-d" />
            <h1 className="text-[26px] font-extrabold">You're all set{state.booking?.lead.name ? `, ${state.booking.lead.name.split(' ')[0]}` : ''}</h1>
            <p className="text-ink2">Booking <b>{id}</b> is paid. We've emailed your confirmation{state.booking?.items.some((i) => i.status === 'on_request') ? '; items marked "being confirmed" are confirmed by our team within 24 hours' : ' and vouchers'}.</p>
            {state.booking && (
              <div className="flex flex-col gap-2">
                {state.booking.items.map((i) => (
                  <div key={i.id} className="flex items-center gap-3 rounded-xl bg-soft p-3 text-sm">
                    <img src={img(i.image)} alt="" className="size-12 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1"><b className="block truncate">{i.title}</b><small className="text-muted">{fmtDay(i.date)}{i.time ? ` · ${i.time}` : ''}</small></div>
                    <Pill tone={ITEM_STATUS[i.status][1]}>{i.status === 'confirmed' ? 'Confirmed' : 'Being confirmed'}</Pill>
                  </div>
                ))}
              </div>
            )}
            <Link to={`/bookings/${encodeURIComponent(id)}`} className={btnClass('lime', 'md', true)}>View vouchers</Link>
          </div>
        ) : (
          <div className="flex flex-col gap-4 rounded-[20px] border border-line p-7">
            <TriangleAlert className="size-12 text-warn" />
            <h1 className="text-[26px] font-extrabold">Payment not completed</h1>
            <p className="text-ink2">{state.error ?? `We haven't received the payment for ${id}. No money was taken. You can try again; your booking is held for 48 hours.`}</p>
            {err && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{err}</p>}
            <Btn block onClick={() => void payNow(id, setErr)}>Try paying again</Btn>
            <button type="button" onClick={() => openChat(`Hi, my payment for ${id} didn't go through.`)} className="text-center text-sm font-semibold text-ink2 underline">Get help in chat</button>
          </div>
        )}
      </div>
    </Layout>
  );
}
