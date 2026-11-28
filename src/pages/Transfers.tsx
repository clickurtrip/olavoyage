import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Briefcase, Car, Check, Hourglass, MessageCircle, Plane, Presentation, RotateCcw, Users } from 'lucide-react';
import type { Place, TransferResult, VehicleOption } from '@shared/types';
import { RouteLink } from '@/components/Cards';
import { Layout } from '@/components/Layout';
import { DateField, PlaceField, TimeField } from '@/components/Pickers';
import { Btn, ErrorBox, Pill, Price, SectionHead, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { waLink } from '@/lib/business';
import { useCart } from '@/lib/cart';
import { track } from '@/lib/track';
import { addDaysIso, cn, fmtDay, img, minutesText } from '@/lib/utils';
import { useAsync, useTitle } from '@/lib/useAsync';
import { NotFound } from './InfoPages';

type Q = { from: string; to: string; date: string; time: string; pax: number; bags: number };

function VehicleRow({ v, selected, onSelect }: { v: VehicleOption; selected: boolean; onSelect: () => void }) {
  return (
    <div className={cn('grid grid-cols-1 overflow-hidden rounded-[20px] border-[1.5px] bg-white sm:grid-cols-[150px_minmax(0,1fr)] md:grid-cols-[240px_minmax(0,1fr)_190px]', selected ? 'border-lime-d shadow-[0_0_0_3px_var(--color-lime-soft)]' : 'border-line')}>
      <img src={img(v.image)} alt={v.models} loading="lazy" className="aspect-[16/9] size-full object-cover sm:aspect-auto sm:min-h-[160px]" />
      <div className="flex min-w-0 flex-col gap-2 px-5 py-4">
        <h3 className="flex flex-wrap items-center gap-2.5 text-[19px]">{v.name}{v.bestValue && <Pill tone="lime">Best value</Pill>}</h3>
        <span className="text-[13.5px] text-muted">{v.models}</span>
        <div className="flex gap-4 text-[13.5px] text-ink2">
          <span className="inline-flex items-center gap-1.5"><Users className="size-4" />Up to {v.pax}</span>
          <span className="inline-flex items-center gap-1.5"><Briefcase className="size-4" />{v.bags} bags</span>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[12.5px] text-ink2">{v.inclusions.map((x) => <span key={x} className="inline-flex items-center gap-1"><Check className="size-[15px] text-lime-d" />{x}</span>)}</div>
      </div>
      <div className="flex items-center justify-between gap-1 border-t border-line px-5 py-4 sm:col-span-2 md:col-span-1 md:flex-col md:items-end md:justify-center md:border-t-0 md:border-l md:text-right">
        <div>
          <small className="block text-xs text-muted">Total, per car</small>
          <Price value={v.price} className="font-display text-[26px] font-extrabold" />
        </div>
        <Btn size="sm" variant={selected ? 'lime' : 'dark'} onClick={onSelect} className="md:mt-2">{selected ? 'Selected' : 'Select'}</Btn>
      </div>
    </div>
  );
}

function Results({ q, places, onChange }: { q: Q; places: Place[]; onChange: (q: Q) => void }) {
  const nav = useNavigate();
  const cart = useCart();
  const [res, setRes] = useState<TransferResult | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState('');
  const key = JSON.stringify(q);
  useEffect(() => {
    if (!q.from || !q.to) return;
    let alive = true;
    setLoading(true);
    setErr('');
    api.transferSearch(q).then(
      (r) => { if (!alive) return; setRes(r); setSel(r.options[0]?.id ?? ''); },
      (e: Error) => alive && (setErr(e.message), setRes(null)),
    ).finally(() => alive && setLoading(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const v = res?.options.find((o) => o.id === sel);
  const add = (go: boolean) => {
    if (!res || !v) return;
    cart.add({
      kind: 'transfer', refId: v.id, title: `${v.name} transfer`, image: v.image, url: `/transfers?${new URLSearchParams({ from: q.from, to: q.to })}`,
      date: q.date, time: q.time, pax: { adults: q.pax, children: 0, infants: 0 }, bags: q.bags, fromId: res.from.id, toId: res.to.id,
      fromName: res.from.name, toName: res.to.name, optionName: v.models, shownPrice: v.price,
    });
    if (go) nav('/checkout');
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line py-4 text-sm text-ink2">
        {res?.durationMin ? <span className="inline-flex items-center gap-2"><Car className="size-[18px] text-lime-d" />{res.distanceKm ? `${res.distanceKm} km · ` : ''}about {minutesText(res.durationMin)}</span> : null}
        {res?.from.type === 'airport' && <span className="inline-flex items-center gap-2"><Plane className="size-[18px] text-lime-d" />Flight tracked</span>}
        {res?.from.type === 'airport' && <span className="inline-flex items-center gap-2"><Presentation className="size-[18px] text-lime-d" />Name board at arrivals</span>}
        {res && <span className="inline-flex items-center gap-2"><Hourglass className="size-[18px] text-lime-d" />{res.waitingMin} min free waiting</span>}
      </div>
      <div className="grid grid-cols-1 items-start gap-8 py-7 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-3.5">
          {err ? (
            <div className="rounded-2xl bg-soft p-6"><p className="font-semibold">{err}</p><a href={waLink(`Hi, I need a transfer from ${places.find((p) => p.id === q.from)?.name} to ${places.find((p) => p.id === q.to)?.name} on ${q.date}.`)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-lime-d underline"><MessageCircle className="size-4" />Ask on WhatsApp</a></div>
          ) : loading && !res ? (
            Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-[170px]" />)
          ) : res && !res.options.length ? (
            <div className="rounded-2xl bg-soft p-6"><p className="font-semibold">No car fits {q.pax} guests and {q.bags} bags on this route online.</p><p className="text-sm text-muted">Try fewer bags, or message us for a bigger vehicle.</p></div>
          ) : (
            res?.options.map((o) => <VehicleRow key={o.id} v={o} selected={o.id === sel} onSelect={() => setSel(o.id)} />)
          )}
          <label className="mt-2 flex items-center gap-2 self-start text-sm text-ink2">
            Large bags
            <select value={q.bags} onChange={(e) => onChange({ ...q, bags: Number(e.target.value) })} className="h-9 rounded-lg border border-line bg-white px-2 font-semibold">
              {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </select>
          </label>
        </div>
        <aside className="flex flex-col gap-3.5 lg:sticky lg:top-[132px]">
          <div className="flex flex-col gap-3 rounded-[18px] border border-line p-[18px]">
            <h3 className="text-base">Your transfer</h3>
            {v && res ? (
              <>
                <div className="flex items-center gap-3 rounded-xl bg-soft p-2.5 text-[13.5px]">
                  <img src={img(v.image)} alt="" className="size-12 rounded-[10px] object-cover" />
                  <div className="min-w-0"><b className="block truncate text-sm">{v.name} · {res.from.code ?? res.from.name} → {res.to.name}</b>{q.date ? fmtDay(q.date) : ''} · {q.time}</div>
                </div>
                {res.from.type === 'airport' && <p className="text-xs text-muted">You'll add your flight number at checkout.</p>}
                <div className="flex justify-between border-t border-dashed border-line pt-3 font-display text-lg font-extrabold"><span>Total</span><Price value={v.price} /></div>
                <Btn block onClick={() => add(true)}>Continue</Btn>
                <Btn block variant="line" onClick={() => add(false)}>Add to cart and keep browsing</Btn>
              </>
            ) : <p className="text-sm text-muted">Choose a car to continue.</p>}
          </div>
          <div className="flex flex-col gap-3 rounded-[18px] border border-line p-[18px] text-[13.5px] text-ink2">
            <div className="flex gap-2.5"><Plane className="mt-0.5 size-[18px] shrink-0 text-lime-d" /><span><b className="block text-sm text-ink">Flight delayed?</b>We track it and adjust pickup at no cost.</span></div>
            <div className="flex gap-2.5"><RotateCcw className="mt-0.5 size-[18px] shrink-0 text-lime-d" /><span><b className="block text-sm text-ink">Plans changed?</b>Full refund up to {res?.freeCancelHours ?? 12} h before pickup.</span></div>
            <div className="flex gap-2.5"><MessageCircle className="mt-0.5 size-[18px] shrink-0 text-lime-d" /><span><b className="block text-sm text-ink">Need help?</b>WhatsApp our transfer desk 24/7.</span></div>
          </div>
        </aside>
      </div>
    </>
  );
}

export default function Transfers() {
  const { route } = useParams();
  const [sp, setSp] = useSearchParams();
  const places = useAsync(() => api.places(), []);
  const routes = useAsync(() => api.routes(), []);
  const r = routes.data?.find((x) => x.slug === route);
  const base = r ? { from: r.from.id, to: r.to.id } : { from: sp.get('from') ?? '', to: sp.get('to') ?? '' };
  const q: Q = { ...base, date: sp.get('date') || addDaysIso(3), time: sp.get('time') || '14:00', pax: Number(sp.get('pax')) || 2, bags: Number(sp.get('bags') ?? 2) };
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [JSON.stringify(q)]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = r ? `${r.from.name} to ${r.to.name}` : 'Airport transfers in Dubai, Abu Dhabi and Nairobi';
  useTitle(`${r ? `${title} transfer` : title} · Ola Voyage`);
  useEffect(() => { if (r) track('view_item', { item_name: title, item_category: 'transfer', value: r.fromPrice.amount, currency: r.fromPrice.currency }); }, [r, title]);
  const apply = (n: Q) => {
    const params = new URLSearchParams({ date: n.date, time: n.time, pax: String(n.pax), bags: String(n.bags) });
    if (r && n.from === r.from.id && n.to === r.to.id) setSp(params, { replace: true });
    else setSp(new URLSearchParams({ from: n.from, to: n.to, ...Object.fromEntries(params) }), { replace: false });
  };
  const hasSearch = !!(q.from && q.to);
  const plist = useMemo(() => places.data ?? [], [places.data]);
  if (route && routes.data && !r) return <NotFound />;

  return (
    <Layout>
      <section className="relative z-10 flex min-h-[420px] items-end text-white">
        {/* Only the photo is clipped, so the place, date and time dropdowns can open below the banner. */}
        <div className="absolute inset-0 overflow-hidden">
          <img src="/images/demo/hero-transfer.jpg" alt="Cars on Sheikh Zayed Road, Dubai" className="absolute inset-0 size-full object-cover" fetchPriority="high" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,12,10,.35),rgba(8,12,10,.82))]" />
        </div>
        <div className="wrap relative flex flex-col gap-4 py-10">
          <h1 className="text-[clamp(30px,4.4vw,50px)] leading-[1.05] font-extrabold">{title}</h1>
          <p className="max-w-[56ch] text-white/85">Fixed price per car, including taxes, tolls and meet &amp; greet. 60 minutes of free waiting at airports.</p>
          <form onSubmit={(e) => { e.preventDefault(); if (draft.from && draft.to) apply(draft); }}
            className="grid grid-cols-1 rounded-2xl border border-white/30 bg-white/12 backdrop-blur-md max-lg:[&>*]:border-b max-lg:[&>*]:border-white/20 lg:grid-cols-[1.5fr_1.5fr_1fr_1fr_0.8fr_auto] lg:[&>*:not(:last-child)]:border-r lg:[&>*:not(:last-child)]:border-white/20">
            <PlaceField dark label="Pickup" places={plist} value={draft.from} onChange={(id) => setDraft({ ...draft, from: id })} exclude={draft.to} />
            <PlaceField dark label="Drop-off" places={plist} value={draft.to} onChange={(id) => setDraft({ ...draft, to: id })} exclude={draft.from} />
            <DateField dark value={draft.date} onChange={(d) => setDraft({ ...draft, date: d })} />
            <TimeField dark value={draft.time} onChange={(t) => setDraft({ ...draft, time: t })} />
            <label className="flex flex-col gap-0.5 px-4 py-2.5">
              <small className="text-xs font-medium text-white/70">Guests</small>
              <select value={draft.pax} onChange={(e) => setDraft({ ...draft, pax: Number(e.target.value) })} className="border-0 bg-transparent p-0 text-[15px] font-semibold text-white outline-none [&>option]:text-ink">
                {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <Btn type="submit" disabled={!draft.from || !draft.to} className="h-auto min-h-[54px] rounded-none lg:rounded-r-[15px]">{hasSearch ? 'Update' : 'Search'}</Btn>
          </form>
        </div>
      </section>
      <div className="wrap">
        {hasSearch ? (
          <Results q={q} places={plist} onChange={apply} />
        ) : routes.error ? <div className="py-8"><ErrorBox message={routes.error.message} onRetry={routes.reload} /></div> : null}

        <section className="py-10">
          <SectionHead title="How it works" />
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              ['Book and pay', 'Pick your car, add your flight number and pay securely. Confirmation is instant.'],
              ["Get your driver's details", 'Name, photo, car and WhatsApp number 12 hours before pickup.'],
              ['Meet at arrivals', 'Your driver waits with your name after baggage claim. Late flight? They wait.'],
            ].map(([t, s], i) => (
              <div key={t} className="flex flex-col gap-2">
                <span className="font-display text-[13px] font-extrabold tracking-wider text-lime-d">STEP {i + 1}</span>
                <b className="font-display text-[17px]">{t}</b>
                <p className="text-sm text-muted">{s}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="pb-12">
          <SectionHead title="Popular routes" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {routes.loading && !routes.data ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[70px]" />) : (routes.data ?? []).map((x) => <RouteLink key={x.slug} r={x} />)}
          </div>
        </section>
      </div>
    </Layout>
  );
}
