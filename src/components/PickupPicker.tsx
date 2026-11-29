// Pickup hotel for an activity with a transfer. The guest picks a place (never free text), and the place must be in the
// pickup area they were priced for: a Deira price can't get a Downtown hotel. If it's elsewhere we offer to switch the
// area at the right price, or to pick another place.
// 1. ClickUrTrip's saved places (instant, filtered in the browser). 2. "Not listed?" → Google Maps (server-side key).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Check, Loader2, MapPin, Search, TriangleAlert, X } from 'lucide-react';
import type { ActivityQuote, CartItem, ItemGuest, PickupLocations, PickupPlace, PlaceSuggestion } from '@shared/types';
import { Price } from '@/components/ui';
import { api } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { useDebounced } from '@/lib/useAsync';
import { cn } from '@/lib/utils';

let placesOnce: Promise<PickupLocations> | null = null;
export function usePickupLocations() {
  const [data, setData] = useState<PickupLocations | null>(null);
  useEffect(() => {
    placesOnce ??= api.pickupLocations().catch((e) => { placesOnce = null; throw e; });
    let alive = true;
    placesOnce.then((d) => alive && setData(d), () => alive && setData({ places: [], areas: {}, google: false }));
    return () => { alive = false; };
  }, []);
  return data;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
/** Same pickup area: same record, or same name (ClickUrTrip has a few duplicate area records). */
const sameArea = (a: string | undefined | null, aName: string | undefined, b: string | undefined, bName: string | undefined) =>
  !!a && !!b && (a === b || (!!aName && !!bName && norm(aName) === norm(bName)));

function matchPlaces(places: PickupPlace[], q: string, areaId: string | undefined, areaName: string | undefined, areas: Record<string, string>) {
  const words = norm(q).split(' ').filter(Boolean);
  const inArea = (p: PickupPlace) => sameArea(p.areaId, areas[p.areaId], areaId, areaName);
  const hits = words.length
    ? places.filter((p) => { const n = norm(`${p.name} ${areas[p.areaId] ?? ''}`); return words.every((w) => n.includes(w)); })
    : places.filter(inArea).filter((p) => p.type === 'Hotel');
  return hits
    .map((p) => ({ p, rank: (inArea(p) ? 0 : 2) + (norm(p.name).startsWith(words[0] ?? '') ? 0 : 1) }))
    .sort((a, b) => a.rank - b.rank || a.p.name.localeCompare(b.p.name))
    .slice(0, 8)
    .map((x) => x.p);
}

type Candidate = { value: ItemGuest; name: string; areaId: string | null; areaName: string };
type Mismatch = Candidate & { quote: ActivityQuote | null | 'loading' };

export function PickupPicker({ item, value, onChange }: { item: CartItem; value: ItemGuest; onChange: (v: ItemGuest) => void }) {
  const cart = useCart();
  const data = usePickupLocations();
  const areas = data?.areas ?? {};
  const [q, setQ] = useState(value.pickup ?? '');
  const [open, setOpen] = useState(false);
  const [google, setGoogle] = useState(false);
  const [gResults, setGResults] = useState<PlaceSuggestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [mismatch, setMismatch] = useState<Mismatch | null>(null);
  const session = useRef(`ov${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
  const box = useRef<HTMLDivElement>(null);

  const picked = !!(value.pickupId || value.pickupPlaceId) && sameArea(value.pickupAreaId, areas[value.pickupAreaId ?? ''], item.areaId, item.areaName);
  const ours = useMemo(() => (data ? matchPlaces(data.places, q, item.areaId, item.areaName, areas) : []), [data, q, item.areaId, item.areaName]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close the list when tapping elsewhere.
  useEffect(() => {
    const on = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', on);
    return () => document.removeEventListener('mousedown', on);
  }, []);

  // Google suggestions (only after the guest asks for them).
  const dq = useDebounced(q, 300);
  useEffect(() => {
    if (!google || dq.trim().length < 3) return void setGResults(null);
    let alive = true;
    setBusy(true);
    api.placeSearch(dq, item.areaId, session.current).then((r) => alive && setGResults(r), () => alive && setGResults([])).finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [dq, google, item.areaId]);

  const choose = (c: Candidate) => {
    setOpen(false);
    setNote('');
    setQ(c.name);
    if (!c.areaId) {
      onChange({ pickup: '' });
      return setNote("We couldn't match this address to one of our pickup areas. Please choose a nearby hotel from the list, or contact us on WhatsApp.");
    }
    if (sameArea(c.areaId, c.areaName, item.areaId, item.areaName)) {
      setMismatch(null);
      return onChange({ ...c.value, pickupAreaId: item.areaId });
    }
    onChange({ pickup: '' });
    setMismatch({ ...c, quote: 'loading' });
    api.activityQuote({ activityId: item.refId, optionId: item.optionId ?? '', transferId: item.transferId ?? '', areaId: c.areaId, date: item.date, ...item.pax })
      .then((r) => setMismatch((m) => (m && m.areaId === c.areaId ? { ...m, quote: r } : m)), () => setMismatch((m) => (m ? { ...m, quote: null } : m)));
  };

  const pickOurs = (p: PickupPlace) =>
    choose({ name: p.name, areaId: p.areaId, areaName: areas[p.areaId] ?? '', value: { pickup: `${p.name}, ${areas[p.areaId] ?? ''}`.replace(/, $/, ''), pickupId: p.id, pickupLat: p.lat, pickupLng: p.lng } });

  const pickGoogle = async (s: PlaceSuggestion) => {
    setBusy(true);
    try {
      const m = await api.placeResolve(s.placeId, session.current);
      session.current = `ov${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      choose({ name: m.name || s.name, areaId: m.areaId, areaName: m.areaName, value: { pickup: `${m.name || s.name}, ${m.address}`, pickupPlaceId: m.placeId, pickupAddress: m.address, pickupLat: m.lat, pickupLng: m.lng } });
    } catch {
      setNote("We couldn't open that place on the map. Please try another one.");
    } finally {
      setBusy(false);
    }
  };

  const switchArea = () => {
    if (!mismatch || !mismatch.areaId || !mismatch.quote || mismatch.quote === 'loading' || !mismatch.quote.available) return;
    const qt = mismatch.quote;
    const how = item.transferId === 'sic' ? 'Shared transfer' : `Private ${qt.vehicle ?? 'car'}`;
    cart.update(item.key, { areaId: mismatch.areaId, areaName: mismatch.areaName, transferName: `${how} from ${mismatch.areaName}`, shownPrice: { amount: qt.total, currency: qt.currency } });
    onChange({ ...mismatch.value, pickupAreaId: mismatch.areaId });
    setMismatch(null);
  };

  const clear = () => { setQ(''); onChange({ pickup: '' }); setMismatch(null); setNote(''); setOpen(true); };

  return (
    <div ref={box} className="relative sm:col-span-2">
      <div className={cn('flex flex-col gap-0.5 rounded-xl border bg-white px-3.5 py-2 focus-within:border-ink2', picked ? 'border-lime-d' : 'border-line')}>
        <span className="text-xs text-muted">Pickup hotel or place in {item.areaName ?? 'your area'}</span>
        <div className="flex items-center gap-2">
          {picked ? <Check className="size-4 shrink-0 text-lime-d" /> : <Search className="size-4 shrink-0 text-muted" />}
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); if (picked) onChange({ pickup: '' }); setMismatch(null); setNote(''); }}
            onFocus={() => setOpen(true)}
            placeholder="Start typing your hotel name"
            autoComplete="off"
            className="w-full border-0 bg-transparent p-0 text-[15px] font-medium outline-none placeholder:text-[#a3aaa6]"
          />
          {busy && <Loader2 className="size-4 shrink-0 animate-spin text-muted" />}
          {q && !busy && <button type="button" aria-label="Clear" onClick={clear} className="text-muted hover:text-ink"><X className="size-4" /></button>}
        </div>
      </div>
      {picked && <p className="mt-1.5 text-[12.5px] text-lime-d">Pickup confirmed in {item.areaName}{value.pickupAddress ? ` · ${value.pickupAddress}` : ''}</p>}

      {open && !picked && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-[340px] overflow-auto rounded-xl border border-line bg-white p-1 shadow-card">
          {!data ? (
            <p className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted"><Loader2 className="size-4 animate-spin" />Loading hotels…</p>
          ) : !google ? (
            <>
              {!q.trim() && ours.length > 0 && <p className="px-3 pt-2 pb-1 text-[11.5px] font-bold tracking-wide text-muted uppercase">Hotels in {item.areaName}</p>}
              {ours.map((p) => {
                const elsewhere = !sameArea(p.areaId, areas[p.areaId], item.areaId, item.areaName);
                return (
                  <button key={p.id} type="button" onClick={() => pickOurs(p)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-soft">
                    <Building2 className="size-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1"><b className="block truncate text-sm">{p.name}</b><small className="text-xs text-muted">{p.type} · {areas[p.areaId]}</small></span>
                    {elsewhere && <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">Other area</span>}
                  </button>
                );
              })}
              {q.trim().length > 1 && !ours.length && <p className="px-3 py-2.5 text-sm text-muted">No saved hotel matches “{q.trim()}”.</p>}
              {data.google ? (
                <button type="button" onClick={() => setGoogle(true)} disabled={q.trim().length < 3} className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-line px-3 py-2.5 text-left text-sm font-semibold text-ink2 hover:bg-soft disabled:opacity-50">
                  <MapPin className="size-4" />Not listed? Search Google Maps{q.trim().length < 3 ? ' (type 3+ letters)' : ` for “${q.trim()}”`}
                </button>
              ) : q.trim().length > 1 && !ours.length && <p className="px-3 pb-2.5 text-[12.5px] text-muted">Try another spelling, or pick a nearby hotel; we'll confirm the exact pickup point on WhatsApp.</p>}
            </>
          ) : (
            <>
              <p className="flex items-center justify-between px-3 pt-2 pb-1 text-[11.5px] font-bold tracking-wide text-muted uppercase">
                Google Maps<button type="button" onClick={() => setGoogle(false)} className="font-semibold normal-case tracking-normal text-ink2 underline">Back to our list</button>
              </p>
              {q.trim().length < 3 && <p className="px-3 py-2.5 text-sm text-muted">Type at least 3 letters.</p>}
              {gResults?.map((s) => (
                <button key={s.placeId} type="button" onClick={() => void pickGoogle(s)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-soft">
                  <MapPin className="size-4 shrink-0 text-muted" />
                  <span className="min-w-0 flex-1"><b className="block truncate text-sm">{s.name}</b><small className="block truncate text-xs text-muted">{s.address}</small></span>
                </button>
              ))}
              {gResults && !gResults.length && <p className="px-3 py-2.5 text-sm text-muted">No places found on Google Maps.</p>}
            </>
          )}
        </div>
      )}

      {note && <p className="mt-2 flex gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{note}</p>}

      {mismatch && (
        <div className="mt-2 flex flex-col gap-2.5 rounded-xl border border-warn/40 bg-warn-soft p-3 text-[13.5px]">
          <p className="flex gap-2 text-ink"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" /><span><b>{mismatch.name}</b> is in <b>{mismatch.areaName}</b>, but this booking is priced for pickup from <b>{item.areaName}</b>.</span></p>
          {mismatch.quote === 'loading' ? (
            <p className="flex items-center gap-2 text-muted"><Loader2 className="size-4 animate-spin" />Checking the price from {mismatch.areaName}…</p>
          ) : mismatch.quote?.available ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={switchArea} className="rounded-full bg-char px-3.5 py-2 text-[13px] font-semibold text-white">
                Switch pickup to {mismatch.areaName} · <Price value={{ amount: mismatch.quote.total, currency: mismatch.quote.currency }} />
              </button>
              <button type="button" onClick={clear} className="rounded-full border border-line bg-white px-3.5 py-2 text-[13px] font-semibold">Choose a place in {item.areaName}</button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-muted">{item.transferId === 'pvt' ? 'Private' : 'Shared'} pickup from {mismatch.areaName} isn't available for this experience{mismatch.quote?.note ? ` (${mismatch.quote.note})` : ''}.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={clear} className="rounded-full bg-char px-3.5 py-2 text-[13px] font-semibold text-white">Choose a place in {item.areaName}</button>
                <Link to={item.url} className="rounded-full border border-line bg-white px-3.5 py-2 text-[13px] font-semibold">Change on the activity page</Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Activity items with a transfer use the picker; everything else keeps a plain text field. */
export const usesPicker = (i: CartItem) => i.kind === 'activity' && !!i.areaId && i.transferId !== 'direct';
