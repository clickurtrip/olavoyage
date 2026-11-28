// Transfer search used on /transfers (dark, over the photo) and in the home page search box (light).
// Four types (ClickUrTrip Transfer Type): airport, local (within a city), inter-city, hourly (half or full day).
// Luggage, child seats and a return trip sit under "More options".
import { useEffect, useState, type FormEvent } from 'react';
import { Briefcase, Clock, Plane, Search, SlidersHorizontal } from 'lucide-react';
import type { Place, TransferMode, TransferSearch } from '@shared/types';
import { addDaysIso, cn } from '@/lib/utils';
import { DateField, PlaceField, TimeField } from './Pickers';
import { Btn } from './ui';

export const MODES: { id: TransferMode; label: string; short: string }[] = [
  { id: 'airport', label: 'Airport transfer', short: 'Airport' },
  { id: 'local', label: 'Local transfer', short: 'Local' },
  { id: 'intercity', label: 'Inter-city', short: 'Inter-city' },
  { id: 'hourly', label: 'Half / Full day', short: 'Half / Full day' },
];

export const DEFAULT_TQ: TransferSearch = { mode: 'airport', from: '', to: '', date: addDaysIso(3), time: '14:00', pax: 2, bags: 2, handBags: 0, childSeats: 0, hours: 10, returnDate: '', returnTime: '' };

/** Reads a transfer search from the page address (?mode=…&from=…). */
export function tqFromParams(sp: URLSearchParams, base: Partial<TransferSearch> = {}): TransferSearch {
  const n = (k: string, d: number) => (sp.has(k) ? Number(sp.get(k)) || 0 : d);
  const mode = (MODES.some((m) => m.id === sp.get('mode')) ? sp.get('mode') : base.mode ?? 'airport') as TransferMode;
  return {
    ...DEFAULT_TQ, ...base, mode,
    from: sp.get('from') ?? base.from ?? '', to: sp.get('to') ?? base.to ?? '',
    date: sp.get('date') || DEFAULT_TQ.date, time: sp.get('time') || DEFAULT_TQ.time,
    pax: n('pax', 2) || 1, bags: n('bags', 2), handBags: n('handBags', 0), childSeats: n('childSeats', 0),
    hours: n('hours', base.hours ?? 10) === 5 ? 5 : 10, returnDate: sp.get('returnDate') ?? '', returnTime: sp.get('returnTime') ?? '',
  };
}

export function tqToParams(q: TransferSearch): URLSearchParams {
  const p = new URLSearchParams({ mode: q.mode, from: q.from, date: q.date, time: q.time, pax: String(q.pax), bags: String(q.bags) });
  if (q.mode === 'hourly') p.set('hours', String(q.hours ?? 10));
  else p.set('to', q.to);
  if (q.handBags) p.set('handBags', String(q.handBags));
  if (q.childSeats) p.set('childSeats', String(q.childSeats));
  if (q.mode !== 'hourly' && q.returnDate) {
    p.set('returnDate', q.returnDate);
    p.set('returnTime', q.returnTime || '12:00');
  }
  return p;
}

function NumSelect({ label, value, onChange, max, dark, hint }: { label: string; value: number; onChange: (n: number) => void; max: number; dark?: boolean; hint?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <small className={cn('text-xs font-medium', dark ? 'text-white/70' : 'text-muted')}>{label}{hint && <span className="opacity-80"> · {hint}</span>}</small>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={cn('h-10 rounded-lg border px-2.5 text-[15px] font-semibold outline-none', dark ? 'border-white/25 bg-white/10 text-white [&>option]:text-ink' : 'border-line bg-white')}>
        {Array.from({ length: max + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
      </select>
    </label>
  );
}

export function TransferForm({ value, places, onSubmit, dark, submitLabel = 'Search' }: {
  value: TransferSearch; places: Place[]; onSubmit: (q: TransferSearch) => void; dark?: boolean; submitLabel?: string;
}) {
  const [q, setQ] = useState<TransferSearch>(value);
  const [more, setMore] = useState(!!(value.handBags || value.childSeats || value.returnDate));
  const [toAirport, setToAirport] = useState(false);
  useEffect(() => {
    setQ(value);
    const from = places.find((p) => p.id === value.from);
    setToAirport(value.mode === 'airport' && !!from && from.type !== 'airport');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(value), places.length]);
  const set = (patch: Partial<TransferSearch>) => setQ((c) => ({ ...c, ...patch }));
  const placeOf = (id: string) => places.find((p) => p.id === id);
  const airports = places.filter((p) => p.type === 'airport');
  const ground = places.filter((p) => p.type !== 'airport');
  const fromP = placeOf(q.from);

  // Which places each field offers, by type.
  let fromList = places;
  let toList = places;
  if (q.mode === 'airport') {
    fromList = toAirport ? ground : airports;
    toList = toAirport ? airports : ground;
  } else if (q.mode === 'local') {
    fromList = ground;
    toList = ground.filter((p) => !fromP || p.city === fromP.city);
  } else if (q.mode === 'intercity') {
    fromList = ground;
    toList = places.filter((p) => !fromP || p.city !== fromP.city);
  } else fromList = ground;

  const setMode = (mode: TransferMode) => {
    // Keep only the places that still make sense for the new type.
    setQ((c) => ({ ...c, mode, from: '', to: '', returnDate: mode === 'hourly' ? '' : c.returnDate }));
    setToAirport(false);
  };
  const ready = !!q.from && (q.mode === 'hourly' || !!q.to);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) onSubmit({ ...q, to: q.mode === 'hourly' ? q.from : q.to, returnTime: q.returnDate ? q.returnTime || '12:00' : '' });
  };
  const box = dark ? 'rounded-2xl border border-white/30 bg-white/12 backdrop-blur-md' : 'rounded-[14px] border border-line bg-white';
  const sep = dark ? '[&>*]:border-white/20' : '[&>*]:border-line';
  const muted = dark ? 'text-white/70' : 'text-muted';
  const extras = (q.bags ? 1 : 0) + (q.handBags ? 1 : 0) + (q.childSeats ? 1 : 0) + (q.returnDate ? 1 : 0);

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div role="tablist" aria-label="Transfer type" className={cn('grid grid-cols-2 gap-1 self-stretch rounded-2xl p-1 sm:flex sm:self-start sm:rounded-full', dark ? 'border border-white/30 bg-white/14 backdrop-blur-md' : 'bg-soft2')}>
        {MODES.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={q.mode === m.id} onClick={() => setMode(m.id)}
            className={cn('rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap', q.mode === m.id ? 'bg-lime text-lime-ink' : dark ? 'text-white/85 hover:text-white' : 'text-ink2 hover:text-ink')}>
            {m.short}
          </button>
        ))}
      </div>
      {q.mode === 'airport' && (
        <div className={cn('-mt-1 flex items-center gap-2 text-sm', dark ? 'text-white/85' : 'text-ink2')}>
          <Plane className="size-4" />
          {[false, true].map((toA) => (
            <button key={String(toA)} type="button" aria-pressed={toAirport === toA}
              onClick={() => { if (toAirport !== toA) { setToAirport(toA); set({ from: q.to, to: q.from }); } }}
              className={cn('rounded-full px-3 py-1 font-semibold', toAirport === toA ? (dark ? 'bg-white text-ink' : 'bg-char text-white') : 'underline-offset-2 hover:underline')}>
              {toA ? 'To the airport' : 'From the airport'}
            </button>
          ))}
        </div>
      )}

      <div className={cn('grid grid-cols-1 sm:grid-cols-2', box, sep, 'max-lg:[&>*]:border-b lg:[&>*:not(:last-child)]:border-r',
        q.mode === 'hourly' ? 'lg:grid-cols-[1.6fr_1fr_1fr_0.9fr_0.7fr_auto]' : 'lg:grid-cols-[1.5fr_1.5fr_1fr_0.9fr_0.7fr_auto]')}>
        <div className="min-w-0">
          <PlaceField dark={dark} label={q.mode === 'airport' && !toAirport ? 'Pickup airport' : 'Pickup'} placeholder={q.mode === 'airport' && !toAirport ? 'Choose an airport' : 'Hotel or address'} places={fromList} value={q.from} onChange={(id) => set({ from: id, ...(q.mode === 'local' && placeOf(q.to)?.city !== placeOf(id)?.city ? { to: '' } : {}) })} exclude={q.to} />
        </div>
        {q.mode === 'hourly' ? (
          <label className="flex min-w-0 flex-col gap-0.5 px-4 py-2.5">
            <small className={cn('text-xs font-medium', muted)}>Duration</small>
            <span className="flex items-center gap-2">
              <Clock className={cn('size-[18px]', muted)} />
              <select value={q.hours} onChange={(e) => set({ hours: Number(e.target.value) })} className={cn('w-full border-0 bg-transparent p-0 text-[15px] font-semibold outline-none', dark && 'text-white [&>option]:text-ink')}>
                <option value={5}>Half day · 5 hours</option>
                <option value={10}>Full day · 10 hours</option>
              </select>
            </span>
          </label>
        ) : (
          <PlaceField dark={dark} label={q.mode === 'airport' && toAirport ? 'Drop-off airport' : 'Drop-off'} placeholder={q.mode === 'airport' && toAirport ? 'Choose an airport' : q.mode === 'intercity' ? 'City, hotel or address' : 'Hotel or address'} places={toList} value={q.to} onChange={(id) => set({ to: id })} exclude={q.from} />
        )}
        <DateField dark={dark} value={q.date} onChange={(d) => set({ date: d, ...(q.returnDate && q.returnDate < d ? { returnDate: d } : {}) })} />
        <TimeField dark={dark} label={q.mode === 'airport' && !toAirport ? 'Landing time' : 'Pickup time'} value={q.time} onChange={(t) => set({ time: t })} />
        <label className="flex min-w-0 flex-col gap-0.5 px-4 py-2.5">
          <small className={cn('text-xs font-medium', muted)}>Guests</small>
          <select value={q.pax} onChange={(e) => set({ pax: Number(e.target.value) })} className={cn('w-full border-0 bg-transparent p-0 text-[15px] font-semibold outline-none', dark && 'text-white [&>option]:text-ink')}>
            {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <Btn type="submit" disabled={!ready} className={cn('h-auto min-h-[54px] rounded-none max-lg:rounded-b-[13px] sm:col-span-2 lg:col-span-1', dark ? 'lg:rounded-r-[15px]' : 'lg:rounded-r-[13px]')}>
          <Search className="size-[18px]" />{submitLabel}
        </Btn>
      </div>

      <div className="flex flex-col gap-3">
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={cn('inline-flex items-center gap-2 self-start text-sm font-semibold', dark ? 'text-white' : 'text-ink2')}>
          <SlidersHorizontal className="size-4" />More options{extras ? <span className="rounded-full bg-lime px-2 py-0.5 text-[11px] text-lime-ink">{q.bags} bags{q.childSeats ? ` · ${q.childSeats} child seat${q.childSeats > 1 ? 's' : ''}` : ''}{q.returnDate ? ' · return' : ''}</span> : null}
        </button>
        {more && (
          <div className={cn('grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,1fr))_2.2fr]', box)}>
            <NumSelect dark={dark} label="Large bags" hint="suitcases" value={q.bags} onChange={(n) => set({ bags: n })} max={12} />
            <NumSelect dark={dark} label="Cabin bags" hint="carry-on" value={q.handBags ?? 0} onChange={(n) => set({ handBags: n })} max={12} />
            <NumSelect dark={dark} label="Child seats" hint="AED 25 each" value={q.childSeats ?? 0} onChange={(n) => set({ childSeats: n })} max={4} />
            {q.mode !== 'hourly' ? (
              <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-3 lg:col-span-1">
                <label className={cn('inline-flex items-center gap-2 text-sm font-semibold', dark && 'text-white')}>
                  <input type="checkbox" checked={!!q.returnDate} onChange={(e) => set({ returnDate: e.target.checked ? addDaysIso(4, q.date) : '', returnTime: e.target.checked ? q.returnTime || '12:00' : '' })} className="size-4 accent-[var(--color-lime-d)]" />
                  Add a return trip
                </label>
                {q.returnDate && (
                  <div className={cn('grid grid-cols-2 rounded-xl border', dark ? 'border-white/25' : 'border-line')}>
                    <DateField dark={dark} label="Return date" value={q.returnDate} min={q.date} onChange={(d) => set({ returnDate: d })} />
                    <TimeField dark={dark} label="Return pickup" value={q.returnTime || '12:00'} onChange={(t) => set({ returnTime: t })} />
                  </div>
                )}
              </div>
            ) : (
              <p className={cn('col-span-2 flex items-center gap-2 text-sm sm:col-span-3 lg:col-span-1', muted)}><Briefcase className="size-4 shrink-0" />The car and driver stay with you; stop as often as you like.</p>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
