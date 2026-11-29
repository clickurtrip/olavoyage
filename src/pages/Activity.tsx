import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Car, Check, ChevronDown, Clock, Heart, Image as ImageIcon, Languages, Loader2, MapPin, RotateCcw, Share2, ShieldCheck, Smartphone, X, Zap, Lock, MessageCircle } from 'lucide-react';
import type { ActivityDetail, ActivityQuote, GetThere, Pax } from '@shared/types';
import { ActivityCard } from '@/components/Cards';
import { GET_THERE, GetThereCapsules, isGetThere, modesAvailable } from '@/components/GetThere';
import { Layout } from '@/components/Layout';
import { Counter, GuestsField, MonthCalendar } from '@/components/Pickers';
import { Btn, Crumbs, ErrorBox, Pill, Price, Rating, SectionHead, Skeleton, savePct } from '@/components/ui';
import { api } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { track } from '@/lib/track';
import { addDaysIso, cn, fmtDateTime, fmtLocalMinus, img, paxText } from '@/lib/utils';
import { useAsync, useDebounced, useTitle } from '@/lib/useAsync';
import { NotFound } from './InfoPages';

export function Accordion({ title, children, open: initial = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="overflow-hidden rounded-[14px] border border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-[18px] py-4 text-left font-display text-base font-bold">
        {title}
        <ChevronDown className={cn('size-5 transition', open && 'rotate-180')} />
      </button>
      {open && <div className="border-t border-line px-[18px] py-4 text-sm text-ink2">{children}</div>}
    </div>
  );
}

export function Gallery({ images, alt }: { images: string[]; alt: string }) {
  const [view, setView] = useState<number | null>(null);
  const g = images.map(img);
  const shown = g.length >= 5 ? 5 : g.length >= 3 ? 3 : g.length;
  return (
    <>
      <div className={cn('mt-[18px] grid h-[260px] gap-2 overflow-hidden rounded-[20px] sm:h-[408px]', shown === 5 ? 'grid-cols-2 grid-rows-[1fr_110px] md:grid-cols-[2fr_1fr_1fr] md:grid-rows-2' : shown === 3 ? 'grid-cols-2 grid-rows-[1fr_110px] md:grid-cols-[2fr_1fr] md:grid-rows-2' : shown === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
        {g.slice(0, shown).map((src, i) => (
          <button key={src + i} type="button" onClick={() => setView(i)} className={cn('relative overflow-hidden', i === 0 && shown > 2 && 'col-span-2 md:col-span-1 md:row-span-2', i > 2 && 'hidden md:block')}>
            <img src={src} alt={i === 0 ? alt : ''} className="size-full object-cover" loading={i ? 'lazy' : 'eager'} />
            {i === shown - 1 && g.length > 1 && (
              <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-[10px] bg-white px-3 py-2 text-[13px] font-semibold text-ink"><ImageIcon className="size-4" />See all {g.length} photos</span>
            )}
          </button>
        ))}
      </div>
      {view !== null && (
        <div role="dialog" aria-label="Photos" className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4">
          <button type="button" aria-label="Close" onClick={() => setView(null)} className="ml-auto grid size-11 place-items-center rounded-full bg-white/15 text-white"><X /></button>
          <div className="flex flex-1 items-center justify-center"><img src={g[view]} alt="" className="max-h-[78vh] max-w-full rounded-xl object-contain" /></div>
          <div className="no-scrollbar flex justify-center gap-2 overflow-x-auto">
            {g.map((src, i) => <button key={src + i} type="button" onClick={() => setView(i)}><img src={src} alt="" className={cn('h-16 w-24 rounded-lg object-cover', i === view ? 'ring-2 ring-lime' : 'opacity-60')} /></button>)}
          </div>
        </div>
      )}
    </>
  );
}

const AREA_KEY = 'ov_pickup_area';
const readArea = () => {
  try {
    return localStorage.getItem(AREA_KEY) ?? '';
  } catch {
    return '';
  }
};

function BookingCard({ a, optionId, onChangeOption, initialMode }: { a: ActivityDetail; optionId: string; onChangeOption: () => void; initialMode?: GetThere }) {
  const nav = useNavigate();
  const cart = useCart();
  const option = a.options.find((o) => o.id === optionId) ?? a.options[0];
  const modes = modesAvailable(a.modes);
  const [mode, setMode] = useState<GetThere>(initialMode && modes.includes(initialMode) ? initialMode : modes[0] ?? 'direct');
  const areas = a.pickupAreas ?? [];
  const [areaId, setAreaId] = useState(() => (areas.some((x) => x.id === readArea()) ? readArea() : ''));
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [pax, setPax] = useState<Pax>({ adults: 2, children: 0, infants: 0 });
  const [quote, setQuote] = useState<ActivityQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [added, setAdded] = useState(false);
  const needsArea = mode !== 'direct';
  const area = areas.find((x) => x.id === areaId);
  const pickArea = (id: string) => {
    setAreaId(id);
    try {
      localStorage.setItem(AREA_KEY, id);
    } catch {
      /* private mode */
    }
  };
  const key = useDebounced(JSON.stringify({ optionId, mode, areaId, date, pax }), 250);
  useEffect(() => {
    if (!date || (needsArea && !areaId)) return void setQuote(null);
    let alive = true;
    setBusy(true);
    setErr('');
    api.activityQuote({ activityId: a.id, optionId, transferId: mode, areaId: needsArea ? areaId : undefined, date, ...pax })
      .then((q) => alive && setQuote(q), (e: Error) => alive && setErr(e.message))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => setTime(''), [date, optionId]);

  const needsTime = option.timed && (quote?.slots.length ?? 0) > 0;
  const ready = !!quote?.available && (!needsTime || !!time) && (!needsArea || !!areaId);
  const modeLabel = GET_THERE.find((m) => m.id === mode)?.label ?? '';
  const headline = a.modes?.[mode] ?? option.adult;
  const save = mode === 'direct' ? savePct(option.adult, option.wasAdult) : 0;
  const addItem = () => {
    if (!quote) return null;
    const how = mode === 'direct' ? 'Ticket only' : `${mode === 'sic' ? 'Shared transfer' : `Private ${quote.vehicle ?? 'car'}`}${area ? ` from ${area.name}` : ''}`;
    return cart.add({
      kind: 'activity', refId: a.id, title: a.name, image: a.image, url: `/things-to-do/${a.citySlug}/${a.slug}?transfer=${mode}`, date, time: time || undefined,
      optionId: option.id, optionName: option.name, transferId: mode, transferName: how, areaId: needsArea ? areaId : undefined, areaName: needsArea ? area?.name : undefined,
      pax, shownPrice: { amount: quote.total, currency: quote.currency },
    });
  };

  return (
    <aside id="book" className="flex flex-col gap-3.5 lg:sticky lg:top-[132px]">
      <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {save > 0 ? <Pill tone="lime">Save {save}%</Pill> : <span />}
          <div className="text-right">
            <small className="text-[13px] text-muted">from {mode === 'direct' && option.wasAdult && <Price value={option.wasAdult} className="line-through" />} {mode === 'pvt' ? 'per adult, 2 sharing' : 'per adult'}</small>
            <Price value={headline} className="block font-display text-[26px] font-extrabold" />
          </div>
        </div>
        {a.options.length > 1 && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-lime-soft px-3.5 py-2.5">
            <div className="min-w-0">
              <small className="block text-xs text-lime-d">Your option</small>
              <b className="block truncate text-[14.5px]">{option.name}</b>
            </div>
            <button type="button" onClick={onChangeOption} className="shrink-0 text-sm font-semibold text-lime-d underline">Change</button>
          </div>
        )}
        <div className="rounded-xl border border-line">
          <GuestsField summary={paxText(pax)} label="Who's travelling?">
            <Counter label="Adults" hint={`Age ${a.ages.childTo + 1}+`} value={pax.adults} onChange={(n) => setPax({ ...pax, adults: n })} min={1} max={a.maxPax ?? 20} />
            {a.ages.childAllowed && <Counter label="Children" hint={`Age ${a.ages.childFrom}–${a.ages.childTo}`} value={pax.children} onChange={(n) => setPax({ ...pax, children: n })} />}
            {a.ages.infantAllowed && <Counter label="Infants" hint={`Under ${a.ages.infantTo + 1}, free`} value={pax.infants} onChange={(n) => setPax({ ...pax, infants: n })} max={6} />}
          </GuestsField>
        </div>
        {modes.length > 1 ? (
          <div className="flex flex-col gap-1.5">
            <small className="text-xs text-muted">How will you get there?</small>
            <GetThereCapsules value={mode} onChange={(v) => v && setMode(v)} available={modes} size="sm" />
          </div>
        ) : (
          <p className="flex items-center gap-2 rounded-xl bg-soft px-3 py-2 text-[13px] font-semibold text-ink2"><Car className="size-4 text-lime-d" />{mode === 'direct' ? 'Ticket only: you reach the venue on your own' : `${modeLabel} included in the price`}</p>
        )}
        {needsArea && (
          <label className="flex flex-col gap-1 rounded-xl border border-line px-3.5 py-2.5">
            <small className="text-xs text-muted">Pickup area (your hotel or home)</small>
            <span className="flex items-center gap-2">
              <MapPin className="size-[18px] shrink-0 text-muted" />
              <select value={areaId} onChange={(e) => pickArea(e.target.value)} className="w-full border-0 bg-transparent p-0 text-[15px] font-semibold outline-none">
                <option value="">Choose your area</option>
                {areas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </span>
            {!areas.length && <small className="text-xs text-warn">Pickup areas are being updated. Message us on WhatsApp to book with a transfer.</small>}
          </label>
        )}
        <div className="rounded-xl border border-line p-3">
          <MonthCalendar value={date} onChange={setDate} min={addDaysIso(1)} isClosed={(d) => a.closedWeekdays.includes(new Date(`${d}T00:00:00`).getDay())} />
        </div>
        {quote && !quote.available && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{quote.note}</p>}
        {err && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{err}</p>}
        {needsTime && (
          <div className="flex flex-col gap-1.5">
            <small className="text-xs text-muted">Time</small>
            <div className="flex flex-wrap gap-1.5">
              {quote!.slots.map((s) => (
                <button key={s.time} type="button" disabled={s.soldOut} onClick={() => setTime(s.time)} aria-pressed={time === s.time}
                  className={cn('rounded-[9px] border px-3 py-1.5 text-[13px] font-semibold', s.soldOut ? 'border-line text-[#b9c0bb] line-through' : time === s.time ? 'border-char bg-char text-white' : 'border-line')}>
                  {s.time}
                  {s.left ? <small className={cn('block text-[10.5px] font-medium', time === s.time ? 'text-lime' : 'text-sale')}>{s.left} left</small> : null}
                </button>
              ))}
            </div>
          </div>
        )}
        {busy && (
          <p role="status" className="flex items-center justify-center gap-2 rounded-xl bg-lime-soft px-3 py-2 text-sm font-semibold text-lime-d"><Loader2 className="size-4 animate-spin" />Updating price…</p>
        )}
        {quote?.available && (
          <div className={cn('flex flex-col gap-1.5 border-t border-dashed border-line pt-3 text-sm tabular-nums transition', busy && 'opacity-40 blur-[1px]')}>
            {quote.lines.map((l) => <div key={l.label} className="flex justify-between gap-3"><span className="text-muted">{l.label}</span><Price value={{ amount: l.amount, currency: quote.currency }} className="font-semibold" /></div>)}
            <div className="flex justify-between font-display text-lg font-extrabold"><span>Total</span><span>{quote.wasTotal && <Price value={{ amount: quote.wasTotal, currency: quote.currency }} className="mr-2 text-sm font-medium text-muted line-through" />}<Price value={{ amount: quote.total, currency: quote.currency }} /></span></div>
            <small className="text-xs text-muted">Taxes included · charged as {quote.currency} {quote.total.toLocaleString('en')}</small>
          </div>
        )}
        {!date ? (
          <p className="text-center text-sm text-muted">Pick a date to see prices{option.timed ? ' and times' : ''}.</p>
        ) : needsArea && !areaId ? (
          <p className="text-center text-sm text-muted">Choose your pickup area to see the price with transfer.</p>
        ) : null}
        <Btn variant="dark" block disabled={!ready || busy} onClick={() => { if (addItem()) setAdded(true); }}>Add to cart</Btn>
        <Btn block disabled={!ready || busy} onClick={() => { if (addItem()) nav('/checkout'); }}>Book now</Btn>
        {added && <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-lime-d"><Check className="size-4" />Added. <Link to="/cart" className="underline">View cart</Link></p>}
        {a.freeCancellation && quote?.available && (quote.freeCancelHours || quote.freeCancelUntil) ? (
          <span className="flex items-center gap-2 text-[13px] font-semibold text-lime-d"><Check className="size-4 shrink-0" />Free cancellation until {time && quote.freeCancelHours ? fmtLocalMinus(date, time, quote.freeCancelHours, a.country) : fmtDateTime(quote.freeCancelUntil!, a.country)}</span>
        ) : a.freeCancellation ? (
          <span className="flex items-center gap-2 text-[13px] font-semibold text-lime-d"><Check className="size-4" />Free cancellation available</span>
        ) : null}
        {!a.instant && <span className="text-xs text-muted">Confirmed by our team within 24 hours. Full refund if we can't confirm.</span>}
      </div>
      <div className="flex flex-col gap-3.5 rounded-[20px] bg-soft p-5 text-[13.5px]">
        <h3 className="text-[17px]">Why book with Ola Voyage?</h3>
        <div className="flex gap-2.5"><ShieldCheck className="mt-0.5 size-[18px] shrink-0 text-lime-d" /><span><b className="block text-sm">We run this experience</b><small className="text-muted">Our own drivers and team on the ground.</small></span></div>
        <div className="flex gap-2.5"><Lock className="mt-0.5 size-[18px] shrink-0 text-lime-d" /><span><b className="block text-sm">Secure payment</b><small className="text-muted">Card, Apple Pay or Google Pay, handled by Nomod.</small></span></div>
        <div className="flex gap-2.5"><MessageCircle className="mt-0.5 size-[18px] shrink-0 text-lime-d" /><span><b className="block text-sm">24/7 WhatsApp</b><small className="text-muted">A real person, any time.</small></span></div>
      </div>
    </aside>
  );
}

export default function Activity() {
  const { city, slug } = useParams();
  const [sp] = useSearchParams();
  const tp = sp.get('transfer');
  const initialMode = isGetThere(tp) ? tp : undefined;
  const { data: a, error, loading, reload } = useAsync(() => api.activity(slug!), [slug]);
  const bookRef = useRef<HTMLDivElement>(null);
  const optionsRef = useRef<HTMLElement>(null);
  const [optionId, setOptionId] = useState('');
  useEffect(() => {
    if (a && !a.options.some((o) => o.id === optionId)) setOptionId(a.options[0]?.id ?? '');
  }, [a, optionId]);
  useTitle(a ? `${a.name} · Ola Voyage` : 'Ola Voyage');
  useEffect(() => {
    if (a) track('view_item', { item_name: a.name, item_category: 'activity', value: a.fromPrice.amount, currency: a.fromPrice.currency });
  }, [a]);
  if (error && (error as { status?: number }).status === 404) return <NotFound />;
  if (a && a.citySlug !== city) return <NotFound />;

  return (
    <Layout bar>
      <div className="wrap pb-24 lg:pb-0">
        {error ? <div className="py-10"><ErrorBox message={error.message} onRetry={reload} /></div> : loading || !a ? (
          <div className="flex flex-col gap-4 py-8"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-[400px]" /></div>
        ) : (
          <>
            <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Things to do', to: '/things-to-do' }, { label: a.cityName, to: `/things-to-do/${a.citySlug}` }, { label: a.category, to: `/things-to-do/${a.citySlug}?category=${a.categorySlug}` }, { label: a.name }]} />
            <div className="flex flex-col gap-2.5 pt-5">
              <h1 className="text-[clamp(24px,3vw,32px)] font-extrabold">{a.name}</h1>
              <div className="flex flex-wrap items-center gap-4 text-sm text-ink2">
                <Rating value={a.rating} count={a.reviews} />
                <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{a.address ?? a.cityName}</span>
                {a.instant && <Pill tone="green"><Zap className="size-3.5" />Instant confirmation</Pill>}
                <span className="ml-auto hidden gap-4 font-semibold sm:flex">
                  <span className="inline-flex items-center gap-1.5"><Heart className="size-[18px]" />Save</span>
                  <button type="button" className="inline-flex items-center gap-1.5" onClick={() => void navigator.share?.({ title: a.name, url: location.href }).catch(() => undefined)}><Share2 className="size-[18px]" />Share</button>
                </span>
              </div>
            </div>
            <Gallery images={a.gallery} alt={a.name} />
            <div className="grid grid-cols-1 items-start gap-10 py-7 lg:grid-cols-[minmax(0,1fr)_380px]">
              <div className="min-w-0">
                <div className="grid grid-cols-1 gap-x-6 gap-y-[18px] border-b border-line pb-6 sm:grid-cols-2">
                  {[
                    [Clock, `${a.duration}${a.timing ? ` · ${a.timing}` : ''}`, a.hotelPickup ? 'Pickup time on your voucher' : 'Arrive 20 min early'],
                    [Zap, a.instant ? 'Instant confirmation' : 'Confirmed within 24 hours', 'Voucher by email and WhatsApp'],
                    a.hotelPickup ? [Car, 'Hotel pickup included', 'From most hotels in the city'] : [MapPin, 'Meet at the venue', a.address ?? ''],
                    [RotateCcw, a.freeCancellation ? 'Free cancellation' : 'Non-refundable', a.freeCancellation ? 'See the policy below' : 'Cannot be cancelled once booked'],
                    [Smartphone, 'Mobile voucher', 'No printing needed'],
                    [Languages, a.languages ?? 'English', 'Languages'],
                  ].map(([I, t, s]) => {
                    const Icon = I as typeof Clock;
                    return (
                      <div key={t as string} className="flex items-start gap-3">
                        <span className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-soft text-ink2"><Icon className="size-[18px]" /></span>
                        <span><b className="block text-[14.5px] font-semibold">{t as string}</b><small className="text-[13px] text-muted">{s as string}</small></span>
                      </div>
                    );
                  })}
                </div>

                <section ref={optionsRef} className="flex scroll-mt-[140px] flex-col gap-3.5 border-b border-line py-6">
                  <h2 className="text-[21px] font-extrabold">Choose your option</h2>
                  <div role="radiogroup" aria-label="Options" className="flex flex-col gap-3">
                    {a.options.map((o) => {
                      const on = o.id === optionId;
                      return (
                        <button key={o.id} type="button" role="radio" aria-checked={on}
                          onClick={() => { setOptionId(o.id); if (window.innerWidth < 1024) bookRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
                          className={cn('grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-3.5 rounded-[14px] border-[1.5px] p-4 text-left transition', on ? 'border-lime-d bg-lime-soft' : 'border-line hover:border-ink2')}>
                          <span className={cn('grid size-[22px] place-items-center rounded-full border-2', on ? 'border-lime-d bg-lime-d' : 'border-line-strong bg-white')}>
                            {on && <Check className="size-3.5 text-white" strokeWidth={3} />}
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-base">{o.name}</h3>
                            {o.description && <p className="text-[13px] text-muted">{o.description}</p>}
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-ink2">{o.features.map((f) => <span key={f} className="inline-flex items-center gap-1"><Check className="size-[15px] text-lime-d" />{f}</span>)}</div>
                          </div>
                          <div className="text-right">
                            {o.wasAdult && <Price value={o.wasAdult} className="block text-xs text-muted line-through" />}
                            <Price value={o.adult} className="font-display text-[19px] font-extrabold" />
                            <small className="block text-xs text-muted">{a.modes?.direct ? 'per adult' : 'per adult + transfer'}</small>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <button type="button" className="self-start text-sm font-semibold text-lime-d underline lg:hidden" onClick={() => bookRef.current?.scrollIntoView({ behavior: 'smooth' })}>Check availability</button>
                </section>

                <section className="flex flex-col gap-3 border-b border-line py-6">
                  <h2 className="text-[21px] font-extrabold">About this experience</h2>
                  <p className="whitespace-pre-line text-ink2">{a.description}</p>
                  {a.highlights.length > 0 && <ul className="mt-1 flex flex-col gap-2">{a.highlights.map((h) => <li key={h} className="flex gap-2"><Check className="mt-0.5 size-[18px] shrink-0 text-lime-d" />{h}</li>)}</ul>}
                </section>

                <section className="flex flex-col gap-2.5 py-6">
                  <Accordion title="Inclusions and exclusions" open>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <ul className="flex flex-col gap-2">{a.inclusions.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-lime-d" />{x}</li>)}</ul>
                      <ul className="flex flex-col gap-2">{a.exclusions.map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-sale" />{x}</li>)}</ul>
                    </div>
                  </Accordion>
                  {a.knowBefore.length > 0 && <Accordion title="Know before you go"><ul className="flex list-disc flex-col gap-1.5 pl-5">{a.knowBefore.map((x) => <li key={x}>{x}</li>)}</ul></Accordion>}
                  <Accordion title="Cancellation policy"><p>{a.cancellation}</p></Accordion>
                  {a.faqs.length > 0 && <Accordion title="Frequently asked questions"><div className="flex flex-col gap-3">{a.faqs.map((f) => <div key={f.q}><b className="block text-ink">{f.q}</b><p>{f.a}</p></div>)}</div></Accordion>}
                </section>
              </div>
              <div ref={bookRef} className="scroll-mt-[140px]">{optionId && <BookingCard a={a} optionId={optionId} initialMode={initialMode} onChangeOption={() => optionsRef.current?.scrollIntoView({ behavior: 'smooth' })} />}</div>
            </div>
            {a.related.length > 0 && (
              <section className="border-t border-line py-10">
                <SectionHead title={`More in ${a.cityName}`} more={{ to: `/things-to-do/${a.citySlug}`, label: 'View all' }} />
                <div className="grid grid-cols-1 gap-[22px] sm:grid-cols-2 lg:grid-cols-4">{a.related.map((r) => <ActivityCard key={r.id} a={r} />)}</div>
              </section>
            )}
            <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-line bg-white px-4 py-3 shadow-[0_-8px_20px_rgba(0,0,0,0.06)] lg:hidden">
              <div><small className="block text-xs text-muted">From</small><Price value={a.fromPrice} className="font-display text-xl font-extrabold" /></div>
              <Btn onClick={() => bookRef.current?.scrollIntoView({ behavior: 'smooth' })}>Check availability</Btn>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}

