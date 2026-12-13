import { Link } from 'react-router-dom';
import { BedDouble, Zap, Car, ChevronRight, Clock, Heart, Plane, Ticket, Utensils } from 'lucide-react';
import type { ActivityCard as A, GetThere, PackageCard as P, TransferRoute } from '@shared/types';
import { cn, img, minutesText } from '@/lib/utils';
import { FromPrice, Pill, Price, savePct } from './ui';

/** `mode` shows the price for that way of getting there and opens the page with it pre-selected. */
export function ActivityCard({ a, className, mode }: { a: A; className?: string; mode?: GetThere }) {
  const price = (mode && a.modes?.[mode]) || a.fromPrice;
  const was = !mode || mode === 'direct' ? a.wasPrice : undefined;
  const save = savePct(price, was);
  const unit = mode === 'pvt' ? 'adult, 2 sharing a car' : 'adult';
  const tag = mode === 'sic' ? 'Shared pickup included' : mode === 'pvt' ? 'Private car' : mode === 'direct' ? 'Ticket only' : '';
  return (
    <Link to={`/things-to-do/${a.citySlug}/${a.slug}${mode ? `?transfer=${mode}` : ''}`} className={cn('group flex min-w-0 flex-col gap-2.5', className)}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-soft2">
        <img src={img(a.image)} alt={a.name} loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-[1.04]" />
        <span className="absolute top-2.5 right-2.5 grid size-[34px] place-items-center rounded-full bg-white/90 text-ink2" aria-hidden>
          <Heart className="size-[18px]" />
        </span>
        {a.badge && <Pill tone="dark" className="absolute top-2.5 left-2.5">{a.badge}</Pill>}
        {save > 0 && <Pill tone="lime" className="absolute bottom-2.5 left-2.5">Save {save}%</Pill>}
        {a.rating ? (
          <Pill tone="white" className="absolute right-2.5 bottom-2.5">
            <span className="text-gold">★</span>
            {a.rating.toFixed(1)}
          </Pill>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-muted">
        <span className="inline-flex items-center gap-1"><Clock className="size-[15px]" />{a.duration}</span>
        {tag ? (
          <span className="inline-flex items-center gap-1"><Car className="size-[15px]" />{tag}</span>
        ) : a.hotelPickup ? (
          <span className="inline-flex items-center gap-1"><Car className="size-[15px]" />Pickup available</span>
        ) : a.instant ? (
          <span className="inline-flex items-center gap-1"><Zap className="size-[15px]" />Instant</span>
        ) : null}
      </div>
      <h3 className="text-[16.5px] leading-snug font-bold">{a.name}</h3>
      <FromPrice price={price} was={was} unit={unit} />
    </Link>
  );
}

const INC_ICON = (s: string) => (/hotel|lodge|resort|night/i.test(s) ? BedDouble : /transfer|jeep|4x4|car|flight/i.test(s) ? Car : /breakfast|board|meal/i.test(s) ? Utensils : Ticket);

export function PackageCard({ p }: { p: P }) {
  return (
    <Link to={`/holiday-packages/${p.slug}`} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white transition hover:shadow-card">
      <div className="relative aspect-[16/10]">
        <img src={img(p.image)} alt={p.title} loading="lazy" className="size-full object-cover" />
        <div className="absolute top-3 left-3 flex gap-1.5">
          <Pill tone="white">{p.nights}N / {p.days}D</Pill>
          {p.badge && <Pill tone="lime">{p.badge}</Pill>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <h3 className="text-[17px] leading-snug font-bold">{p.title}</h3>
        <div className="flex flex-wrap items-center gap-1 text-[13px] text-muted">
          {p.cities.map((c, i) => (
            <span key={c.name} className="inline-flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3.5" />}
              <b className="font-semibold text-ink2">{c.name}</b> {c.nights}N
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-ink2">
          {p.includes.map((s) => {
            const I = INC_ICON(s);
            return (
              <span key={s} className="inline-flex items-center gap-1.5">
                <I className="size-4 text-lime-d" />
                {s}
              </span>
            );
          })}
        </div>
        <div className="mt-auto flex items-end justify-between gap-2.5 border-t border-dashed border-line pt-3">
          <div>
            {p.fromPrice.amount > 0 ? (
              <>
                <small className="block text-xs text-muted">From, per person</small>
                <Price value={p.fromPrice} className="font-display text-xl font-extrabold" />
              </>
            ) : <b className="font-display text-lg font-extrabold">Price on request</b>}
          </div>
          <span className="inline-flex h-9 items-center rounded-[10px] bg-char px-3.5 text-[13.5px] font-bold text-white">View details</span>
        </div>
      </div>
    </Link>
  );
}

export function RouteLink({ r }: { r: TransferRoute }) {
  const name = r.mode === 'hourly' ? `${r.from.city} · ${r.hours === 5 ? 'half day (5 h)' : 'full day (10 h)'}` : `${r.from.code ?? r.from.name} → ${r.to.code ?? r.to.name}`;
  const Icon = r.mode === 'hourly' ? Clock : r.from.type === 'airport' || r.to.type === 'airport' ? Plane : Car;
  return (
    <Link to={`/transfers/${r.slug}`} className="flex items-center justify-between gap-2.5 rounded-2xl border border-line bg-white px-4 py-3.5 transition hover:border-ink2">
      <div className="min-w-0">
        <b className="flex items-center gap-1.5 text-[14.5px]">
          <Icon className="size-4 shrink-0 text-lime-d" />
          <span className="truncate">{name}</span>
        </b>
        <small className="text-[12.5px] text-muted">{r.mode === 'hourly' ? 'Car with driver' : r.durationMin ? minutesText(r.durationMin) : 'Fixed price'} · per car</small>
      </div>
      <Price value={r.fromPrice} className="font-display font-extrabold whitespace-nowrap" />
    </Link>
  );
}
