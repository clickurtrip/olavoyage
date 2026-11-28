import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const pad = (n: number) => String(n).padStart(2, '0');

/** Date as YYYY-MM-DD (local). */
export const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => toIso(new Date());
export const addDaysIso = (days: number, from?: string) => {
  const d = from ? new Date(`${from}T00:00:00`) : new Date();
  d.setDate(d.getDate() + days);
  return toIso(d);
};
const asDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);

/** "Sat, 12 Dec" */
export const fmtDay = (iso: string) => asDate(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
/** "12 Dec 2026" */
export const fmtLong = (iso: string) => asDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** "Sat, 12 Dec 2026" */
export const fmtFull = (iso: string) => asDate(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** Tours are shown in their own local time, labelled, because most visitors book from abroad. */
const ZONES: Record<string, [string, string]> = { AE: ['Asia/Dubai', 'Dubai time'], KE: ['Africa/Nairobi', 'Kenya time'] };

/** "11 Dec, 15:00 Dubai time" (or Kenya time). */
export const fmtDateTime = (iso: string, country = 'AE') => {
  const [tz, label] = ZONES[country] ?? ZONES.AE;
  return `${new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })} ${label}`;
};

/** A local date + time minus some hours, still in the tour's local time: ("2026-12-12", "16:30", 24) → "11 Dec, 16:30 Dubai time". */
export const fmtLocalMinus = (date: string, time: string, hours: number, country = 'AE') => {
  const d = new Date(`${date}T${time}:00Z`);
  d.setTime(d.getTime() - hours * 3600_000);
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${day}, ${d.toISOString().slice(11, 16)} ${(ZONES[country] ?? ZONES.AE)[1]}`;
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const minutesText = (n: number) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);

export const paxText = (p: { adults: number; children: number; infants?: number }) =>
  [plural(p.adults, 'adult'), p.children ? plural(p.children, 'child', 'children') : '', p.infants ? plural(p.infants, 'infant') : ''].filter(Boolean).join(', ');

/** Images from Bubble come as //cdn… */
export const img = (u?: string) => (!u ? '' : u.startsWith('//') ? `https:${u}` : u);

/** Readable first-name cookie set at login (grants nothing; see functions/_lib/session.ts). */
export const whoName = () => {
  const m = /(?:^|;\s*)ov_who=([^;]*)/.exec(typeof document === 'undefined' ? '' : document.cookie);
  return m ? decodeURIComponent(m[1]) : '';
};
