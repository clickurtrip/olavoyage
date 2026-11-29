// Instant price for an activity option, ticket + chosen way of getting there, for the guests chosen.
// Same rules as the server quote (functions/_lib/live-activities.ts), which re-checks every booking:
// - Ticket only: ticket × guests.
// - Shared pickup (SIC): (ticket + shared price) per guest; needs at least 2 guests or the service's minimum.
// - Private (PVT): ticket × guests + car price; the smallest car that fits the group (else several of the largest).
//   Per person = ticket + car price ÷ guests.
import type { ActivityOption, CarPrice, GetThere, Pax } from '@shared/types';

export type OptionPrice = {
  ok: boolean;
  /** Why it can't be priced (no pickup from this area, too few guests). */
  note?: string;
  total: number;
  perPerson: number;
  car?: CarPrice & { count: number };
  minPax: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The way of getting there to use for an option: the one asked for if offered, else its first. */
export const modeFor = (o: ActivityOption, want: GetThere): GetThere => (o.modes?.includes(want) ? want : o.modes?.[0] ?? 'direct');

export function minPaxFor(o: ActivityOption, mode: GetThere, areaId: string): number {
  const base = o.minPax ?? 1;
  if (mode !== 'sic') return base;
  return Math.max(2, base, o.sicByArea?.[areaId]?.minPax ?? 0);
}

export function optionPrice(o: ActivityOption, mode: GetThere, areaId: string, pax: Pax): OptionPrice {
  const n = Math.max(1, pax.adults + pax.children);
  const ticket = o.adult.amount * pax.adults + o.child.amount * pax.children;
  const minPax = minPaxFor(o, mode, areaId);
  const out = (total: number, extra: Partial<OptionPrice> = {}): OptionPrice => ({ ok: true, total: r2(total), perPerson: r2(total / n), minPax, ...extra });
  if (mode === 'direct') return out(ticket);
  if (mode === 'sic') {
    const s = o.sicByArea?.[areaId];
    if (!s) return { ok: false, note: 'No shared pickup from this area', total: 0, perPerson: 0, minPax };
    if (s.maxPax && n > s.maxPax) return { ok: false, note: `Shared pickup takes up to ${s.maxPax} guests`, total: 0, perPerson: 0, minPax };
    return out(ticket + s.adult * pax.adults + s.child * pax.children);
  }
  const cars = o.pvtByArea?.[areaId] ?? [];
  if (!cars.length) return { ok: false, note: 'No private car from this area', total: 0, perPerson: 0, minPax };
  const fit = cars.filter((c) => c.seats >= n).sort((x, y) => x.unit - y.unit || x.seats - y.seats)[0];
  const big = [...cars].sort((x, y) => y.seats - x.seats)[0];
  const car = fit ? { ...fit, count: 1 } : { ...big, count: Math.ceil(n / big.seats) };
  return out(ticket + car.unit * car.count, { car });
}
