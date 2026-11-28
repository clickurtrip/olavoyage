import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BedDouble, Car, Check, MapPin, MessageCircle, PawPrint, Plane, Ticket, Utensils, X } from 'lucide-react';
import type { PackageDetail, PackageQuote, Rooms } from '@shared/types';
import { PackageCard } from '@/components/Cards';
import { Layout } from '@/components/Layout';
import { Counter, DateField, GuestsField } from '@/components/Pickers';
import { Btn, Crumbs, ErrorBox, Pill, Price, Rating, Skeleton, savePct } from '@/components/ui';
import { api } from '@/lib/api';
import { waLink } from '@/lib/business';
import { useCart } from '@/lib/cart';
import { track } from '@/lib/track';
import { addDaysIso, cn, fmtLong, img, plural } from '@/lib/utils';
import { useAsync, useDebounced, useTitle } from '@/lib/useAsync';
import { Accordion, Gallery } from './Activity';
import { NotFound } from './InfoPages';

export function PackagesList() {
  const [sp, setSp] = useSearchParams();
  const country = sp.get('country') ?? '';
  const list = useAsync(() => api.packages(country || undefined), [country]);
  useTitle('Holiday packages to Dubai, Abu Dhabi and Kenya · Ola Voyage');
  return (
    <Layout>
      <div className="wrap">
        <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Holiday packages' }]} />
        <div className="flex flex-wrap items-end justify-between gap-4 pt-6">
          <div>
            <h1 className="text-[clamp(26px,3.4vw,38px)] font-extrabold">Holiday packages</h1>
            <p className="mt-1 max-w-[62ch] text-muted">Hotels, transfers and tours in one price. Our team confirms your hotels within 24 hours, or you get a full refund.</p>
          </div>
          <div className="flex gap-2">
            {[['', 'All'], ['AE', 'UAE'], ['KE', 'Kenya']].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setSp(k ? { country: k } : {}, { replace: true })} className={cn('h-10 rounded-full px-4 text-sm font-semibold', country === k ? 'bg-char text-white' : 'bg-soft text-ink2')}>{l}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-[22px] py-8 sm:grid-cols-2 lg:grid-cols-3">
          {list.error ? <ErrorBox message={list.error.message} onRetry={list.reload} /> : list.loading && !list.data ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[380px]" />) : (list.data ?? []).map((p) => <PackageCard key={p.id} p={p} />)}
        </div>
        <div className="mb-12 flex flex-col items-start gap-3 rounded-[20px] bg-soft p-6 sm:flex-row sm:items-center sm:justify-between">
          <div><b className="font-display text-lg">Want something different?</b><p className="text-sm text-muted">Tell us your dates and budget. We'll build a package around you, usually within a few hours.</p></div>
          <a href={waLink('Hi Ola Voyage, I would like a custom holiday package.')} target="_blank" rel="noreferrer" onClick={() => track('generate_lead', { item_category: 'package' })} className="inline-flex h-12 items-center gap-2 rounded-xl border-[1.5px] border-line bg-white px-5 font-bold"><MessageCircle className="size-[18px]" />Plan it on WhatsApp</a>
        </div>
      </div>
    </Layout>
  );
}

const HL_ICONS = [PawPrint, BedDouble, Utensils, Plane, Ticket, Car];

function PackageBooking({ p }: { p: PackageDetail }) {
  const nav = useNavigate();
  const cart = useCart();
  const [date, setDate] = useState('');
  const [rooms, setRooms] = useState<Rooms>({ rooms: 1, adults: 2, childrenWithBed: 0, childrenNoBed: 0, infants: 0 });
  const [quote, setQuote] = useState<PackageQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useDebounced(JSON.stringify({ date, rooms }), 250);
  useEffect(() => {
    if (!date) return;
    let alive = true;
    setBusy(true);
    api.packageQuote({ packageId: p.id, date, ...rooms }).then((q) => alive && setQuote(q), () => undefined).finally(() => alive && setBusy(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const save = savePct(p.fromPrice, p.wasPrice);
  const guests = rooms.adults + rooms.childrenWithBed + rooms.childrenNoBed;
  const book = () => {
    if (!quote?.available) return;
    cart.add({
      kind: 'package', refId: p.id, title: p.title, image: p.image, url: `/holiday-packages/${p.slug}`, date, rooms,
      pax: { adults: rooms.adults, children: rooms.childrenWithBed + rooms.childrenNoBed, infants: rooms.infants },
      optionName: `${p.nights} nights`, shownPrice: { amount: quote.total, currency: quote.currency },
    });
    nav('/checkout');
  };
  return (
    <aside className="flex flex-col gap-3 rounded-[20px] border border-line bg-white p-5 shadow-card lg:sticky lg:top-[132px]">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {save > 0 ? <Pill tone="lime">Save {save}%</Pill> : <span />}
        <div className="text-right">
          <small className="text-[13px] text-muted">from {p.wasPrice && <Price value={p.wasPrice} className="line-through" />} per person</small>
          <Price value={p.fromPrice} className="block font-display text-[26px] font-extrabold" />
        </div>
      </div>
      <div className="rounded-xl border border-line"><DateField label="Start date" value={date} onChange={setDate} min={addDaysIso(7)} /></div>
      <div className="rounded-xl border border-line">
        <GuestsField label="Rooms and guests" summary={`${plural(rooms.rooms, 'room')} · ${plural(guests, 'guest')}`}>
          <Counter label="Rooms" value={rooms.rooms} onChange={(n) => setRooms({ ...rooms, rooms: n })} min={1} max={6} />
          <Counter label="Adults" value={rooms.adults} onChange={(n) => setRooms({ ...rooms, adults: n })} min={1} />
          <Counter label="Children with bed" hint="Age 6–11" value={rooms.childrenWithBed} onChange={(n) => setRooms({ ...rooms, childrenWithBed: n })} />
          <Counter label="Children without bed" hint="Age 2–5" value={rooms.childrenNoBed} onChange={(n) => setRooms({ ...rooms, childrenNoBed: n })} />
          <Counter label="Infants" hint="Under 2" value={rooms.infants} onChange={(n) => setRooms({ ...rooms, infants: n })} max={4} />
        </GuestsField>
      </div>
      {quote && !quote.available && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{quote.note}</p>}
      {quote?.available && (
        <div className={cn('flex flex-col gap-1.5 border-t border-dashed border-line pt-3 text-sm tabular-nums', busy && 'opacity-60')}>
          {quote.lines.map((l) => <div key={l.label} className="flex justify-between gap-3"><span className="text-muted">{l.label}</span><Price value={{ amount: l.amount, currency: quote.currency }} className="font-semibold" /></div>)}
          <div className="flex justify-between font-display text-lg font-extrabold"><span>Total</span><Price value={{ amount: quote.total, currency: quote.currency }} /></div>
          <small className="text-xs text-muted">Taxes included</small>
        </div>
      )}
      {!date && <p className="text-center text-sm text-muted">Pick a start date to see the price.</p>}
      <Btn block disabled={!quote?.available || busy} onClick={book}>Book now</Btn>
      <a href={waLink(`Hi, I'd like to customise "${p.title}".`)} target="_blank" rel="noreferrer" onClick={() => track('generate_lead', { item_name: p.title, item_category: 'package' })} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border-[1.5px] border-line font-bold"><MessageCircle className="size-[18px]" />Customise on WhatsApp</a>
      <span className="flex items-center gap-2 text-[13px] font-semibold text-lime-d"><Check className="size-4" />Hotels confirmed within 24 h, or full refund</span>
    </aside>
  );
}

export function PackagePage() {
  const { slug } = useParams();
  const { data: p, error, loading, reload } = useAsync(() => api.package(slug!), [slug]);
  const [tab, setTab] = useState('itinerary');
  useTitle(p ? `${p.title} · Ola Voyage` : 'Ola Voyage');
  useEffect(() => { if (p) track('view_item', { item_name: p.title, item_category: 'package', value: p.fromPrice.amount, currency: p.fromPrice.currency }); }, [p]);
  if (error && (error as { status?: number }).status === 404) return <NotFound />;
  const goto = (id: string) => { setTab(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <Layout>
      <div className="wrap">
        {error ? <div className="py-10"><ErrorBox message={error.message} onRetry={reload} /></div> : loading || !p ? (
          <div className="flex flex-col gap-4 py-8"><Skeleton className="h-[400px]" /><Skeleton className="h-10 w-2/3" /></div>
        ) : (
          <>
            <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Holiday packages', to: '/holiday-packages' }, { label: p.country === 'KE' ? 'Kenya' : 'UAE', to: `/holiday-packages?country=${p.country}` }, { label: p.title }]} />
            <Gallery images={p.gallery} alt={p.title} />
            <div className="flex flex-col gap-2.5 pt-5">
              <div className="flex flex-wrap gap-2">
                <Pill>{p.nights} nights / {p.days} days</Pill>
                {p.validTill && <Pill tone="green">Prices valid until {fmtLong(p.validTill)}</Pill>}
              </div>
              <h1 className="text-[clamp(24px,3vw,32px)] font-extrabold">{p.title}</h1>
              <div className="flex flex-wrap items-center gap-4 text-sm text-ink2">
                <Rating value={p.rating} count={p.reviews} />
                <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{p.cities.map((c) => `${c.name} ${c.nights}N`).join(' · ')}</span>
              </div>
            </div>
            <div className="grid grid-cols-1 items-start gap-10 py-7 lg:grid-cols-[minmax(0,1fr)_380px]">
              <div className="min-w-0">
                <p className="text-ink2">{p.overview}</p>
                <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                  {p.highlights.map((h, i) => {
                    const I = HL_ICONS[i % HL_ICONS.length];
                    return <div key={h.title} className="flex flex-col gap-1 rounded-[14px] bg-soft p-3.5"><I className="size-5 text-lime-d" /><b className="font-display text-[15px]">{h.title}</b><small className="text-[12.5px] text-muted">{h.text}</small></div>;
                  })}
                </div>
                <div className="no-scrollbar sticky top-[64px] z-10 mt-6 flex gap-1.5 overflow-x-auto border-b border-line bg-white md:top-[118px]">
                  {[['itinerary', 'Itinerary'], ['inclusions', 'Inclusions'], ['hotels', 'Hotels'], ['policies', 'Policies']].map(([id, l]) => (
                    <button key={id} type="button" onClick={() => goto(id)} className={cn('border-b-[2.5px] px-3.5 py-3 text-[14.5px] font-semibold whitespace-nowrap', tab === id ? 'border-lime-d text-ink' : 'border-transparent text-muted')}>{l}</button>
                  ))}
                </div>
                <section id="itinerary" className="scroll-mt-[180px] py-6">
                  <h2 className="mb-4 text-[21px] font-extrabold">Day by day</h2>
                  <ol className="flex flex-col">
                    {p.itinerary.map((d, i) => (
                      <li key={d.day} className="relative grid grid-cols-[44px_minmax(0,1fr)] gap-3.5 pb-[18px]">
                        {i < p.itinerary.length - 1 && <span className="absolute top-10 bottom-0 left-[21px] w-0.5 bg-line" aria-hidden />}
                        <span className="z-[1] grid size-11 place-items-center rounded-full bg-lime-soft font-display text-[13px] font-extrabold text-lime-d">D{d.day}</span>
                        <div className="grid grid-cols-1 gap-3.5 rounded-2xl border border-line p-3.5 sm:grid-cols-[minmax(0,1fr)_130px]">
                          <div>
                            <h3 className="text-base">{d.title}</h3>
                            <p className="mt-1 text-sm text-ink2">{d.text}</p>
                            <div className="mt-2 flex flex-wrap gap-1.5">{d.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div>
                          </div>
                          {d.image && <img src={img(d.image)} alt="" loading="lazy" className="hidden aspect-[4/3] w-full rounded-[10px] object-cover sm:block" />}
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
                <section id="inclusions" className="scroll-mt-[180px] border-t border-line py-6">
                  <h2 className="mb-4 text-[21px] font-extrabold">What's included</h2>
                  <div className="grid grid-cols-1 gap-4 text-sm text-ink2 sm:grid-cols-2">
                    <ul className="flex flex-col gap-2">{p.inclusions.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-lime-d" />{x}</li>)}</ul>
                    <ul className="flex flex-col gap-2">{p.exclusions.map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-sale" />{x}</li>)}</ul>
                  </div>
                </section>
                <section id="hotels" className="scroll-mt-[180px] border-t border-line py-6">
                  <h2 className="mb-4 text-[21px] font-extrabold">Where you'll stay</h2>
                  <div className="flex flex-col gap-3">
                    {p.hotels.map((h) => (
                      <div key={h.name} className="flex items-center gap-3.5 rounded-2xl border border-line p-3">
                        {h.image ? <img src={img(h.image)} alt="" loading="lazy" className="h-[90px] w-[120px] shrink-0 rounded-[10px] object-cover" /> : <span className="grid h-[90px] w-[120px] shrink-0 place-items-center rounded-[10px] bg-soft"><BedDouble className="text-muted" /></span>}
                        <div><b className="text-[15px]">{h.name}{h.stars ? ` · ${h.stars}★` : ''}</b><small className="block text-[13px] text-muted">{h.city} · {plural(h.nights, 'night')} · {h.meals}</small></div>
                      </div>
                    ))}
                  </div>
                </section>
                <section id="policies" className="scroll-mt-[180px] flex flex-col gap-2.5 border-t border-line py-6">
                  <h2 className="mb-2 text-[21px] font-extrabold">Policies</h2>
                  <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink2">{p.policies.map((x) => <li key={x}>{x}</li>)}</ul>
                  {p.faqs.map((f) => <Accordion key={f.q} title={f.q}><p>{f.a}</p></Accordion>)}
                </section>
              </div>
              <PackageBooking p={p} />
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
