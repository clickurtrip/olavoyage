import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Car, MapPin, Search, Sun, Ticket } from 'lucide-react';
import type { Destination, Place } from '@shared/types';
import { api } from '@/lib/api';
import { track } from '@/lib/track';
import { addDaysIso, cn, plural } from '@/lib/utils';
import { Counter, DateField, GuestsField, PlaceField, TimeField } from './Pickers';
import { Btn } from './ui';

type Tab = 'tours' | 'transfers' | 'packages';

export function SearchBox({ initial = 'tours', destinations }: { initial?: Tab; destinations: Destination[] }) {
  const [tab, setTab] = useState<Tab>(initial);
  const nav = useNavigate();
  const [city, setCity] = useState('dubai');
  const [q, setQ] = useState('');
  const [date, setDate] = useState('');
  const [adults, setAdults] = useState(2);
  const [places, setPlaces] = useState<Place[]>([]);
  const [from, setFrom] = useState('pl_dxb_t3');
  const [to, setTo] = useState('');
  const [tdate, setTdate] = useState(addDaysIso(3));
  const [time, setTime] = useState('14:00');
  const [pax, setPax] = useState(2);
  const [country, setCountry] = useState('');
  useEffect(() => {
    if (tab === 'transfers' && !places.length) api.places().then(setPlaces, () => undefined);
  }, [tab, places.length]);

  const go = () => {
    if (tab === 'tours') {
      track('search', { search_term: q || city });
      const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(date ? { date } : {}), ...(adults !== 2 ? { adults: String(adults) } : {}) });
      nav(`/things-to-do/${city}${qs.toString() ? `?${qs}` : ''}`);
    } else if (tab === 'transfers') {
      if (!to) return;
      track('search', { search_term: `transfer ${from} ${to}` });
      nav(`/transfers?${new URLSearchParams({ from, to, date: tdate, time, pax: String(pax) })}`);
    } else nav(`/holiday-packages${country ? `?country=${country}` : ''}`);
  };

  const TABS: [Tab, string, typeof Ticket][] = [['tours', 'Things to do', Ticket], ['transfers', 'Airport transfers', Car], ['packages', 'Holiday packages', Sun]];
  return (
    <div className="max-w-[1020px] rounded-[20px] bg-white p-2.5 text-ink shadow-pop">
      <div className="flex flex-wrap gap-1 px-1 pt-1 pb-2.5" role="tablist">
        {TABS.map(([k, label, I]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-sm font-semibold', tab === k ? 'bg-soft2 text-ink' : 'text-muted hover:text-ink')}>
            <I className={cn('size-[18px]', tab === k && 'text-lime-d')} />{label}
          </button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); go(); }}
        className={cn('grid overflow-visible rounded-[14px] border border-line [&>*]:border-line max-md:[&>*]:border-b md:[&>*:not(:last-child)]:border-r',
          tab === 'packages' ? 'md:grid-cols-[1.6fr_1fr_auto]' : 'md:grid-cols-[1.3fr_1.3fr_1fr_1fr_auto]')}>
        {tab === 'tours' && (
          <>
            <label className="flex min-w-0 flex-col gap-0.5 px-4 py-2.5">
              <small className="text-xs font-medium text-muted">Destination</small>
              <span className="flex items-center gap-2"><MapPin className="size-[18px] text-muted" />
                <select value={city} onChange={(e) => setCity(e.target.value)} className="w-full border-0 bg-transparent p-0 text-[15px] font-semibold outline-none">
                  {destinations.map((d) => <option key={d.slug} value={d.slug}>{d.name}, {d.countryName === 'United Arab Emirates' ? 'UAE' : d.countryName}</option>)}
                </select>
              </span>
            </label>
            <label className="flex min-w-0 flex-col gap-0.5 px-4 py-2.5">
              <small className="text-xs font-medium text-muted">Experience</small>
              <span className="flex items-center gap-2"><Search className="size-[18px] shrink-0 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Desert safari, Burj Khalifa…" className="w-full min-w-0 border-0 bg-transparent p-0 text-[15px] font-semibold outline-none placeholder:font-medium placeholder:text-[#a3aaa6]" />
              </span>
            </label>
            <DateField value={date} onChange={setDate} placeholder="Any date" />
            <GuestsField summary={plural(adults, 'adult')}>
              <Counter label="Adults" value={adults} onChange={setAdults} min={1} />
            </GuestsField>
          </>
        )}
        {tab === 'transfers' && (
          <>
            <PlaceField label="Pickup" places={places} value={from} onChange={setFrom} exclude={to} />
            <PlaceField label="Drop-off" places={places} value={to} onChange={setTo} exclude={from} />
            <DateField value={tdate} onChange={setTdate} min={addDaysIso(1)} />
            <div className="grid grid-cols-2 max-md:border-b md:border-r">
              <TimeField value={time} onChange={setTime} label="Time" />
              <label className="flex flex-col gap-0.5 px-4 py-2.5">
                <small className="text-xs font-medium text-muted">Guests</small>
                <select value={pax} onChange={(e) => setPax(Number(e.target.value))} className="border-0 bg-transparent p-0 text-[15px] font-semibold outline-none">
                  {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          </>
        )}
        {tab === 'packages' && (
          <>
            <label className="flex min-w-0 flex-col gap-0.5 px-4 py-2.5">
              <small className="text-xs font-medium text-muted">Where to</small>
              <span className="flex items-center gap-2"><MapPin className="size-[18px] text-muted" />
                <select value={country} onChange={(e) => setCountry(e.target.value)} className="w-full border-0 bg-transparent p-0 text-[15px] font-semibold outline-none">
                  <option value="">UAE and Kenya</option><option value="AE">UAE (Dubai, Abu Dhabi)</option><option value="KE">Kenya (Masai Mara, Diani)</option>
                </select>
              </span>
            </label>
            <div className="flex flex-col justify-center px-4 py-2.5 text-sm text-muted">Hotels, transfers and tours in one price</div>
          </>
        )}
        <Btn type="submit" className="h-auto min-h-[52px] rounded-none md:rounded-r-[13px]" disabled={tab === 'transfers' && !to}>
          <Search className="size-[18px]" />Search
        </Btn>
      </form>
    </div>
  );
}
