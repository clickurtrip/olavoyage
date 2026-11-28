// Date, guests and place pickers used by the search boxes and booking cards.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, MapPin, Minus, Plane, Plus, Search, Users } from 'lucide-react';
import type { Place } from '@shared/types';
import { addDaysIso, cn, fmtDay, toIso } from '@/lib/utils';

/** Closes on outside click / Escape. */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return { open, setOpen, ref };
}

export function PopField({ label, value, icon, children, open, setOpen, boxRef, className, panelClass, dark }: {
  label: string; value: ReactNode; icon?: ReactNode; children: ReactNode; open: boolean; setOpen: (v: boolean) => void;
  boxRef: React.RefObject<HTMLDivElement | null>; className?: string; panelClass?: string; dark?: boolean;
}) {
  return (
    <div ref={boxRef} className={cn('relative min-w-0', className)}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full min-w-0 flex-col items-start gap-0.5 px-4 py-2.5 text-left">
        <small className={cn('text-xs font-medium', dark ? 'text-white/70' : 'text-muted')}>{label}</small>
        <b className={cn('flex w-full min-w-0 items-center gap-2 text-[15px] font-semibold', dark && 'text-white')}>
          {icon}
          <span className="truncate">{value}</span>
          <ChevronDown className={cn('ml-auto size-4 shrink-0', dark ? 'text-white/60' : 'text-muted')} />
        </b>
      </button>
      {open && <div className={cn('absolute top-[calc(100%+8px)] left-0 z-40 rounded-2xl border border-line bg-white p-3 text-ink shadow-pop', panelClass)}>{children}</div>}
    </div>
  );
}

// ---------- Calendar ----------

export function MonthCalendar({ value, onChange, min, isClosed, max }: { value: string; onChange: (d: string) => void; min: string; max?: string; isClosed?: (d: string) => boolean }) {
  const [month, setMonth] = useState(() => (value || min).slice(0, 7));
  const days = useMemo(() => {
    const first = new Date(`${month}-01T00:00:00`);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return [...Array(lead).fill(''), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)] as string[];
  }, [month]);
  const shift = (n: number) => {
    const d = new Date(`${month}-01T00:00:00`);
    d.setMonth(d.getMonth() + n);
    setMonth(toIso(d).slice(0, 7));
  };
  const canBack = month > min.slice(0, 7);
  return (
    <div className="w-[290px] max-w-full">
      <div className="mb-2 flex items-center justify-between font-display text-sm font-bold">
        <button type="button" aria-label="Previous month" disabled={!canBack} onClick={() => shift(-1)} className="grid size-8 place-items-center rounded-full hover:bg-soft disabled:opacity-30"><ChevronLeft className="size-4" /></button>
        {new Date(`${month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        <button type="button" aria-label="Next month" onClick={() => shift(1)} className="grid size-8 place-items-center rounded-full hover:bg-soft"><ChevronRight className="size-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[13px] tabular-nums">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <i key={d} className="py-1 text-[11px] text-muted not-italic">{d}</i>)}
        {days.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const off = d < min || (max ? d > max : false) || !!isClosed?.(d);
          return (
            <button key={d} type="button" disabled={off} onClick={() => onChange(d)} aria-pressed={d === value}
              className={cn('rounded-lg py-1.5', off ? 'text-[#c3c9c4] line-through decoration-[#d9ddd7]' : 'hover:bg-soft2', d === value && 'bg-char font-bold text-white hover:bg-char')}>
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DateField({ label = 'Date', value, onChange, min = addDaysIso(1), isClosed, className, dark, placeholder = 'Select a date' }: {
  label?: string; value: string; onChange: (d: string) => void; min?: string; isClosed?: (d: string) => boolean; className?: string; dark?: boolean; placeholder?: string;
}) {
  const p = usePopover();
  return (
    <PopField label={label} value={value ? fmtDay(value) : placeholder} icon={<Calendar className={cn('size-[18px] shrink-0', dark ? 'text-white/70' : 'text-muted')} />} open={p.open} setOpen={p.setOpen} boxRef={p.ref} className={className} dark={dark}>
      <MonthCalendar value={value} min={min} isClosed={isClosed} onChange={(d) => { onChange(d); p.setOpen(false); }} />
    </PopField>
  );
}

// ---------- Guests ----------

export function Counter({ label, hint, value, onChange, min = 0, max = 20 }: { label: string; hint?: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="flex items-center justify-between gap-6 py-2 text-sm">
      <div>
        <b className="block font-semibold">{label}</b>
        {hint && <small className="text-xs text-muted">{hint}</small>}
      </div>
      <div className="flex items-center gap-3 font-bold tabular-nums">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className="grid size-8 place-items-center rounded-full border border-line disabled:opacity-30"><Minus className="size-4" /></button>
        <span className="w-4 text-center" aria-live="polite">{value}</span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className="grid size-8 place-items-center rounded-full border border-line disabled:opacity-30"><Plus className="size-4" /></button>
      </div>
    </div>
  );
}

export function GuestsField({ label = 'Travellers', summary, children, className, dark }: { label?: string; summary: string; children: ReactNode; className?: string; dark?: boolean }) {
  const p = usePopover();
  return (
    <PopField label={label} value={summary} icon={<Users className={cn('size-[18px] shrink-0', dark ? 'text-white/70' : 'text-muted')} />} open={p.open} setOpen={p.setOpen} boxRef={p.ref} className={className} panelClass="w-[300px] max-w-[calc(100vw-32px)] right-0 left-auto" dark={dark}>
      <div className="divide-y divide-line">{children}</div>
      <button type="button" onClick={() => p.setOpen(false)} className="mt-2 w-full rounded-lg bg-char py-2 text-sm font-bold text-white">Done</button>
    </PopField>
  );
}

// ---------- Places (transfers) ----------

export function PlaceField({ label, places, value, onChange, exclude, className, dark, placeholder = 'Airport, hotel or area' }: {
  label: string; places: Place[]; value: string; onChange: (id: string) => void; exclude?: string; className?: string; dark?: boolean; placeholder?: string;
}) {
  const p = usePopover();
  const [q, setQ] = useState('');
  const sel = places.find((x) => x.id === value);
  const list = places.filter((x) => x.id !== exclude && (!q || `${x.name} ${x.code ?? ''} ${x.city}`.toLowerCase().includes(q.toLowerCase())));
  const groups = [...new Set(list.map((x) => x.city))];
  const Icon = sel?.type === 'airport' ? Plane : MapPin;
  return (
    <PopField label={label} value={sel?.name ?? placeholder} icon={<Icon className={cn('size-[18px] shrink-0', dark ? 'text-white/70' : 'text-muted')} />} open={p.open} setOpen={(v) => { p.setOpen(v); setQ(''); }} boxRef={p.ref} className={className} panelClass="w-[340px] max-w-[calc(100vw-32px)]" dark={dark}>
      <label className="mb-2 flex items-center gap-2 rounded-xl border border-line px-3 py-2">
        <Search className="size-4 text-muted" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search airports, hotels, areas" className="w-full border-0 bg-transparent text-sm outline-none" />
      </label>
      <div className="max-h-[300px] overflow-y-auto">
        {groups.map((g) => (
          <div key={g}>
            <div className="px-2 pt-2 pb-1 text-[11px] font-bold tracking-wide text-muted uppercase">{g}</div>
            {list.filter((x) => x.city === g).map((x) => (
              <button key={x.id} type="button" onClick={() => { onChange(x.id); p.setOpen(false); }} className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-soft', x.id === value && 'bg-lime-soft')}>
                {x.type === 'airport' ? <Plane className="size-4 shrink-0 text-lime-d" /> : <MapPin className="size-4 shrink-0 text-muted" />}
                {x.name}
              </button>
            ))}
          </div>
        ))}
        {!list.length && <p className="p-3 text-sm text-muted">No match. Message us on WhatsApp for any other address.</p>}
      </div>
    </PopField>
  );
}

export const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export function TimeField({ label = 'Pickup time', value, onChange, className, dark }: { label?: string; value: string; onChange: (t: string) => void; className?: string; dark?: boolean }) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-0.5 px-4 py-2.5', className)}>
      <small className={cn('text-xs font-medium', dark ? 'text-white/70' : 'text-muted')}>{label}</small>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn('w-full border-0 bg-transparent p-0 text-[15px] font-semibold outline-none', dark && 'text-white [&>option]:text-ink')}>
        {TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
    </label>
  );
}
