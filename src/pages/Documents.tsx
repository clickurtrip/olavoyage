// Printable documents for a paid booking: service vouchers (one per service, no prices) and the invoice.
// Plain A4 pages without the site header so "Print / Save as PDF" gives a clean document.
import { useParams, Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import type { Booking, BookingItem } from '@shared/types';
import { OtpLogin } from '@/components/OtpLogin';
import { ErrorBox, Skeleton, btnClass } from '@/components/ui';
import { api } from '@/lib/api';
import { BUSINESS } from '@/lib/business';
import { fmtDateTime, fmtFull, fmtLong } from '@/lib/utils';
import { useAsync, useTitle } from '@/lib/useAsync';
import { useMe } from '@/pages/Bookings';

const money = (n: number, cur: string) => `${cur} ${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const KIND: Record<string, string> = { activity: 'Tour / activity', transfer: 'Transfer', package: 'Holiday package' };

function Shell({ title, children, booking }: { title: string; children: (b: Booking) => React.ReactNode; booking?: string }) {
  const { id } = useParams();
  const [me, setMe] = useMe();
  const b = useAsync(() => (me ? api.booking(id!) : Promise.resolve(null)), [me?.id, id]);
  useTitle(`${title} ${id} · Ola Voyage`);
  return (
    <div className="min-h-screen bg-soft py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-[820px] px-4 print:max-w-none print:px-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link to={`/bookings/${encodeURIComponent(id ?? booking ?? '')}`} className="text-sm font-semibold text-ink2">← Back to booking</Link>
          {b.data && <button onClick={() => window.print()} className={btnClass('dark', 'sm')}><Printer className="size-4" />Print / Save as PDF</button>}
        </div>
        {me === undefined ? <Skeleton className="h-60" /> : !me ? (
          <div className="rounded-[20px] bg-white p-6"><OtpLogin title={`Log in to see this ${title.toLowerCase()}`} onDone={setMe} /></div>
        ) : b.error ? <ErrorBox message={b.error.message} onRetry={b.reload} /> : !b.data ? <Skeleton className="h-96" /> : !b.data.paid ? (
          <div className="rounded-[20px] bg-white p-6 text-ink2">This booking isn't paid yet, so there's no {title.toLowerCase()} to show.</div>
        ) : children(b.data)}
      </div>
    </div>
  );
}

function Head({ doc, right }: { doc: string; right: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b-2 border-char pb-4">
      <div>
        <img src="/images/logo.png" alt="Ola Voyage" className="h-10" />
        <p className="mt-2 text-[12px] leading-snug text-ink2">{BUSINESS.legalName}<br />{BUSINESS.address}<br />{BUSINESS.bookingsEmail} · olavoyage.ae{BUSINESS.trn && <><br />TRN {BUSINESS.trn}</>}</p>
      </div>
      <div className="text-right"><h1 className="font-display text-2xl font-extrabold tracking-tight uppercase">{doc}</h1>{right}</div>
    </div>
  );
}

const Row = ({ k, v, wide }: { k: string; v?: React.ReactNode; wide?: boolean }) =>
  v ? <div className={wide ? 'col-span-2' : ''}><small className="block text-[11px] tracking-wide text-muted uppercase">{k}</small><b className="text-[14px] font-semibold">{v}</b></div> : null;

function VoucherPage({ b, i, n, of }: { b: Booking; i: BookingItem; n: number; of: number }) {
  const v = i.voucher;
  const time = v?.pickupTime ?? i.time;
  return (
    <section className="mb-6 rounded-[18px] bg-white p-7 shadow-card print:mb-0 print:rounded-none print:p-0 print:shadow-none print:[break-after:page] last:print:[break-after:auto]">
      <Head doc="Service voucher" right={<p className="mt-1 text-[12px] text-ink2">Voucher {n} of {of}<br />Booking <b>{b.id}</b></p>} />
      <div className="mt-5 flex items-start justify-between gap-4">
        <div><small className="text-[11px] tracking-wide text-muted uppercase">{KIND[i.kind] ?? i.kind}</small><h2 className="font-display text-xl font-extrabold">{i.title}</h2><p className="text-sm text-ink2">{i.summary}</p></div>
        <div className="shrink-0 rounded-xl border-2 border-dashed border-char px-4 py-2 text-center"><small className="block text-[10px] tracking-wide text-muted uppercase">Confirmation no.</small><b className="font-display text-lg">{v?.ref ?? b.id}</b></div>
      </div>
      {i.status !== 'confirmed' && <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">{i.status === 'on_request' ? 'Being confirmed by our team. Please wait for the confirmation email before you travel.' : `Status: ${i.status}`}</p>}
      <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-soft p-4 print:border print:border-line print:bg-white">
        <Row k="Lead guest" v={b.lead.name} />
        <Row k="Mobile" v={b.lead.mobile} />
        <Row k="Date" v={fmtFull(i.date)} />
        <Row k={i.kind === 'activity' && !v?.pickupTime ? 'Time' : 'Pickup time'} v={time} />
        <Row k="Pickup from" v={v?.pickupPlace} wide />
        <Row k="Meeting point" v={v?.meetingPoint} wide />
        <Row k="Driver" v={v?.driverName} />
        <Row k="Driver mobile" v={v?.driverPhone} />
        <Row k="Vehicle" v={v?.vehicle} />
      </div>
      {v?.notes && <p className="mt-4 text-sm"><b>Notes: </b>{v.notes}</p>}
      <div className="mt-5 text-[13px] leading-relaxed text-ink2">
        <b className="text-ink">Good to know</b>
        <ul className="mt-1 list-disc pl-5">
          <li>Show this voucher (printed or on your phone) with a photo ID or passport.</li>
          {v?.pickupTime || /pickup|transfer/i.test(i.summary) ? <li>Be ready in your hotel lobby 10 minutes before pickup. Pickup can be up to 30 minutes later in traffic.</li> : <li>Please arrive 15 minutes before your time.</li>}
          {!v?.driverName && /pickup|transfer/i.test(i.summary) && <li>Driver and car details are sent by email 12 hours before pickup.</li>}
          <li>{i.freeCancelUntil ? `Free cancellation until ${fmtDateTime(i.freeCancelUntil, i.country)}. After that the booking is non-refundable.` : 'This booking is non-refundable.'}</li>
        </ul>
      </div>
      <p className="mt-6 border-t border-line pt-3 text-[12px] text-muted">Need help on the day? Chat with us at olavoyage.ae or email {BUSINESS.bookingsEmail} with booking {b.id}.</p>
    </section>
  );
}

export function VoucherDoc() {
  return <Shell title="Voucher">{(b) => {
    const items = b.items.filter((i) => i.status !== 'cancelled');
    return <>{items.map((i, k) => <VoucherPage key={i.id} b={b} i={i} n={k + 1} of={items.length} />)}</>;
  }}</Shell>;
}

export function InvoiceDoc() {
  return <Shell title="Invoice">{(b) => {
    const cur = b.total.currency;
    const total = b.payment?.amount ?? b.total.amount;
    const vat = BUSINESS.trn ? Math.round((total * 5 / 105) * 100) / 100 : 0;
    const paidAt = b.payment?.paidAt ?? b.createdAt;
    return (
      <section className="rounded-[18px] bg-white p-7 shadow-card print:rounded-none print:p-0 print:shadow-none">
        <Head doc={BUSINESS.trn ? 'Tax invoice' : 'Invoice'} right={<p className="mt-1 text-[12px] leading-snug text-ink2">Invoice no. <b>{b.invoiceNo ?? b.id}</b><br />Date {fmtLong(paidAt)}<br />Booking {b.id}</p>} />
        <div className="mt-5 grid grid-cols-2 gap-6 text-[13.5px]">
          <div><small className="block text-[11px] tracking-wide text-muted uppercase">Bill to</small><b>{b.lead.name}</b><br />{b.lead.email}{b.lead.mobile && <><br />{b.lead.mobile}</>}</div>
          <div className="text-right"><small className="block text-[11px] tracking-wide text-muted uppercase">Status</small><b className="text-lime-d">PAID</b><br />{b.payment ? `${b.payment.method} · ref ${b.payment.id}` : ''}</div>
        </div>
        <table className="mt-6 w-full text-[13.5px]">
          <thead><tr className="border-b-2 border-char text-left text-[11px] tracking-wide text-muted uppercase"><th className="py-2 pr-2">#</th><th className="py-2 pr-2">Description</th><th className="py-2 pr-2">Service date</th><th className="py-2 text-right">Amount ({cur})</th></tr></thead>
          <tbody>
            {b.items.map((i, k) => (
              <tr key={i.id} className="border-b border-line align-top">
                <td className="py-2.5 pr-2">{k + 1}</td>
                <td className="py-2.5 pr-2"><b className="font-semibold">{i.title}</b><br /><span className="text-ink2">{i.summary}</span>{i.status === 'cancelled' && <span className="text-warn"> · cancelled</span>}</td>
                <td className="py-2.5 pr-2 whitespace-nowrap">{fmtLong(i.date)}</td>
                <td className="py-2.5 text-right whitespace-nowrap">{money(i.price.amount, cur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 ml-auto w-full max-w-[300px] text-[13.5px]">
          {b.discount && <div className="flex justify-between py-1"><span>Partner discount{b.partner ? ` (${b.partner.code})` : ''}</span><span>− {money(b.discount.amount, cur)}</span></div>}
          {vat > 0 && <>
            <div className="flex justify-between py-1"><span>Amount excl. VAT</span><span>{money(total - vat, cur)}</span></div>
            <div className="flex justify-between py-1"><span>VAT 5%</span><span>{money(vat, cur)}</span></div>
          </>}
          <div className="flex justify-between border-t-2 border-char py-2 text-base font-extrabold"><span>Total{vat > 0 ? ' incl. VAT' : ''}</span><span>{money(total, cur)}</span></div>
          <div className="flex justify-between py-1 text-ink2"><span>Paid {fmtLong(paidAt)}</span><span>{money(total, cur)}</span></div>
          <div className="flex justify-between py-1 font-semibold"><span>Balance due</span><span>{money(0, cur)}</span></div>
        </div>
        <p className="mt-8 border-t border-line pt-3 text-[12px] text-muted">{BUSINESS.trn ? 'Prices include 5% VAT. ' : 'Prices include all taxes. '}Cancellations and refunds follow the terms shown at booking and at olavoyage.ae/terms. This is a computer-generated invoice and needs no signature.</p>
      </section>
    );
  }}</Shell>;
}
