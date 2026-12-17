// "Why book with us" confidence cards, shown on the home page and on every product page.
import { BadgeCheck, Handshake, Headset, ShieldCheck, Star, Users } from 'lucide-react';

const CARDS = [
  [BadgeCheck, '10+ years in travel', 'More than a decade arranging tours, transfers and holidays across the UAE.'],
  [Handshake, 'Direct with suppliers', 'We deal directly with hotels, attractions and drivers. No middlemen, no surprises.'],
  [Users, 'Our own team on the ground', 'Our own drivers, guides and operations desk in Dubai and Nairobi.'],
  [ShieldCheck, 'Safe, all-in prices', 'Secure card, Apple Pay and Google Pay payments. VAT and fees included.'],
  [Headset, 'Help that answers', '24/7 support by chat and email, before and during your trip.'],
  [Star, 'Real guest reviews', 'Only travellers who booked with us can review a trip.'],
] as const;

export function TrustCards({ compact }: { compact?: boolean }) {
  const list = compact ? CARDS.slice(0, 4) : CARDS;
  return (
    <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${compact ? '' : 'lg:grid-cols-3'}`}>
      {list.map(([Icon, t, s]) => (
        <div key={t} className="flex gap-3 rounded-2xl border border-line bg-white p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime-soft text-lime-d"><Icon className="size-5" aria-hidden="true" /></span>
          <span><b className="block font-display text-[15px] font-bold">{t}</b><span className="text-[13.5px] text-muted">{s}</span></span>
        </div>
      ))}
    </div>
  );
}
