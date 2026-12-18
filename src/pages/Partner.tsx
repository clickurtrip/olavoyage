// Partner area for BnB partners: their link, QR and code, how much of their margin they pass on to guests,
// and what they have earned (commission counts once the guest's trip is over).
import { useEffect, useState } from 'react';
import { Copy, Download, LogOut, User as UserIcon } from 'lucide-react';
import type { PartnerSaleStatus } from '@shared/types';
import { Layout } from '@/components/Layout';
import { OtpLogin } from '@/components/OtpLogin';
import { Btn, ErrorBox, Pill, Skeleton } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useMe } from '@/pages/Bookings';
import { cn, fmtDay } from '@/lib/utils';
import { useAsync, useTitle } from '@/lib/useAsync';

const aed = (n: number) => `AED ${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const STATUS: Record<PartnerSaleStatus, [string, 'soft' | 'warn' | 'green' | 'sale']> = {
  awaiting_payment: ['Not paid yet', 'warn'],
  upcoming: ['Trip upcoming', 'soft'],
  earned: ['Earned', 'green'],
  paid_out: ['Paid out', 'soft'],
  cancelled: ['Cancelled', 'sale'],
};

/** QR code of the partner link, drawn in the browser (the QR in ClickUrTrip points somewhere else). */
function useQr(text: string) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!text) return;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const q = qrcode(0, 'M');
      q.addData(text);
      q.make();
      setSrc(q.createDataURL(8, 16));
    });
  }, [text]);
  return src;
}

export function PartnerPage() {
  const [me, setMe] = useMe();
  useTitle('Partner area · Ola Voyage');
  const data = useAsync(() => (me ? api.partnerMe() : Promise.resolve(null)), [me?.id]);
  const p = data.data?.partner;
  const [share, setShare] = useState(25);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (p) setShare(Math.round(p.share * 100)); }, [p?.share]);
  const qr = useQr(p?.url ?? '');

  const saveShare = async () => {
    setMsg('');
    try {
      await api.partnerShare(share);
      setMsg('Saved. New bookings use this share (it can take up to 10 minutes to show at checkout).');
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : "We couldn't save it. Please try again.");
    }
  };
  // Example: a tour where the margin you share with the guest is AED 27.
  const exDiscount = Math.round(27 * share) / 100;

  return (
    <Layout soft>
      <div className="wrap max-w-[960px] py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-[28px] font-extrabold">Partner area</h1>
          {me && (
            <span className="flex items-center gap-3 text-sm text-muted">
              <UserIcon className="size-4" />{me.email}
              <button type="button" onClick={() => void api.logout().then(() => { setMe(null); window.location.href = '/'; })} className="inline-flex items-center gap-1 font-semibold text-ink2 underline"><LogOut className="size-4" />Log out</button>
            </span>
          )}
        </div>
        {me === undefined ? <Skeleton className="h-40" /> : !me ? (
          <div className="rounded-[20px] bg-white p-6"><OtpLogin title="Partner login" sub="Use the email of your partner account. We'll send you a 6-digit code." onDone={setMe} /></div>
        ) : data.error ? <ErrorBox message={data.error.message} onRetry={data.reload} /> : !data.data ? <Skeleton className="h-60" /> : !p ? (
          <div className="rounded-[20px] bg-white p-6 text-[15px] leading-relaxed">
            <b>This email isn't linked to a partner account.</b>
            <p className="mt-1 text-ink2">If you run a BnB or holiday home and want to offer your guests Ola Voyage tours with a discount while you earn, email us at <a className="font-semibold underline" href="mailto:info@olavoyage.ae">info@olavoyage.ae</a>.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {([['Upcoming', data.data.totals?.upcoming ?? 0, 'Trips not over yet'], ['Earned', data.data.totals?.earned ?? 0, 'Trips done, to be paid to you'], ['Paid out', data.data.totals?.paidOut ?? 0, 'Already paid to you']] as const).map(([t, v, s]) => (
                <div key={t} className="rounded-[18px] bg-white p-5">
                  <small className="text-xs font-semibold tracking-wide text-muted uppercase">{t}</small>
                  <div className="font-display text-[24px] font-extrabold tabular-nums">{aed(v)}</div>
                  <small className="text-[12.5px] text-muted">{s}</small>
                </div>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-[1fr_220px]">
              <div className="flex flex-col gap-4 rounded-[20px] bg-white p-5">
                <div>
                  <h2 className="text-lg font-extrabold">{p.name}</h2>
                  <p className="text-sm text-ink2">Share your link or your code with guests. Bookings made with either are yours.</p>
                </div>
                <div>
                  <small className="text-xs font-semibold text-muted uppercase">Your link</small>
                  <div className="mt-1 flex gap-2">
                    <input readOnly value={p.url} className="min-w-0 flex-1 rounded-xl border border-line px-3 py-2 text-sm" onFocus={(e) => e.target.select()} />
                    <Btn size="sm" variant="line" onClick={() => void navigator.clipboard.writeText(p.url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}><Copy className="size-4" />{copied ? 'Copied' : 'Copy'}</Btn>
                  </div>
                </div>
                <div>
                  <small className="text-xs font-semibold text-muted uppercase">Your code</small>
                  <div className="font-display text-[22px] font-extrabold tracking-wider">{p.code}</div>
                  <small className="text-[12.5px] text-muted">Guests type it in the code box at checkout. If a guest types a different code, that code is used.</small>
                </div>
                <div className="border-t border-dashed border-line pt-4">
                  <small className="text-xs font-semibold text-muted uppercase">Discount for your guests</small>
                  <p className="text-sm text-ink2">Your earning on each booking is the difference between our website price and your partner price. Choose how much of it goes to your guest as a discount; you keep the rest.</p>
                  <div className="mt-2 flex items-center gap-3">
                    <input type="range" min={0} max={100} step={5} value={share} onChange={(e) => setShare(Number(e.target.value))} className="flex-1" aria-label="Share passed on to guests" />
                    <b className="w-14 text-right tabular-nums">{share}%</b>
                  </div>
                  <p className="mt-1 text-[13px] text-muted">Example: if the difference on a tour is AED 27, your guest saves {aed(exDiscount)} and you earn {aed(27 - exDiscount)}.</p>
                  <div className="mt-2 flex items-center gap-3">
                    <Btn size="sm" onClick={() => void saveShare()} disabled={share === Math.round(p.share * 100)}>Save</Btn>
                    {msg && <small className="text-[13px] text-ink2">{msg}</small>}
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-center gap-2 rounded-[20px] bg-white p-5">
                {qr ? <img src={qr} alt="QR code of your partner link" className="w-full max-w-[180px]" /> : <Skeleton className="size-[180px]" />}
                {qr && <a href={qr} download={`ola-voyage-${p.code}.gif`} className="inline-flex items-center gap-1 text-sm font-semibold underline"><Download className="size-4" />Download QR</a>}
                <small className="text-center text-[12px] text-muted">Print it for your guest room or welcome pack.</small>
              </div>
            </div>

            <div className="rounded-[20px] bg-white p-5">
              <h2 className="mb-3 text-lg font-extrabold">Bookings</h2>
              {data.data.sales?.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px] tabular-nums">
                    <thead><tr className="border-b border-line text-left text-[11px] tracking-wide text-muted uppercase"><th className="py-2 pr-3">Booking</th><th className="py-2 pr-3">Guest</th><th className="py-2 pr-3">Trip</th><th className="py-2 pr-3">Via</th><th className="py-2 pr-3 text-right">Guest paid</th><th className="py-2 pr-3 text-right">Guest saved</th><th className="py-2 pr-3 text-right">You earn</th><th className="py-2">Status</th></tr></thead>
                    <tbody>
                      {data.data.sales.map((s) => (
                        <tr key={s.bookingId} className={cn('border-b border-line align-top', s.status === 'cancelled' && 'text-muted line-through')}>
                          <td className="py-2 pr-3 font-semibold">{s.bookingId}</td>
                          <td className="py-2 pr-3">{s.guest}</td>
                          <td className="py-2 pr-3"><span className="block max-w-[260px] truncate">{s.items}</span><small className="text-muted">{fmtDay(s.firstDate)}{s.lastDate !== s.firstDate ? ` to ${fmtDay(s.lastDate)}` : ''}</small></td>
                          <td className="py-2 pr-3 capitalize">{s.via}</td>
                          <td className="py-2 pr-3 text-right">{aed(s.total)}</td>
                          <td className="py-2 pr-3 text-right">{aed(s.discount)}</td>
                          <td className="py-2 pr-3 text-right font-semibold">{aed(s.commission)}</td>
                          <td className="py-2"><Pill tone={STATUS[s.status][1]}>{STATUS[s.status][0]}</Pill>{s.payoutRef && <small className="block text-muted">ref {s.payoutRef}</small>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-muted">No bookings yet. Share your link or code with your guests to get started.</p>}
              <p className="mt-3 text-[12.5px] text-muted">You earn once the guest has paid and the trip is over. Cancelled bookings don't earn.</p>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
