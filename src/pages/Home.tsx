import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, Hourglass, Lock, MessageCircle, Phone, Plane, RotateCcw, ShieldCheck, Smartphone, Ticket, Users, Zap } from 'lucide-react';
import type { TransferResult } from '@shared/types';
import { ActivityCard, PackageCard } from '@/components/Cards';
import { Layout } from '@/components/Layout';
import { SearchBox } from '@/components/SearchBox';
import { Pill, Price, SectionHead, Skeleton, btnClass } from '@/components/ui';
import { api } from '@/lib/api';
import { addDaysIso, img } from '@/lib/utils';
import { useAsync, useTitle } from '@/lib/useAsync';
import { GoogleReviewsSection } from '@/components/GoogleReviews';

export default function Home() {
  useTitle('Ola Voyage · Tours, transfers and holidays in the UAE and Kenya');
  const dests = useAsync(() => api.destinations(), []);
  const acts = useAsync(() => api.activities({ city: 'dubai' }), []);
  const pkgs = useAsync(() => api.packages(), []);
  const sample = useAsync<TransferResult | null>(() => api.transferSearch({ mode: 'airport', from: 'pl_dxb_t3', to: 'pl_marina', date: addDaysIso(3), time: '14:00', pax: 1, bags: 0 }).catch(() => null), []);
  const best = (acts.data ?? []).filter((a) => a.popular).concat((acts.data ?? []).filter((a) => !a.popular)).slice(0, 4);

  return (
    <Layout>
      <div className="wrap">
        <section className="relative z-10 mt-[18px] flex min-h-[540px] items-end text-white">
          {/* Only the photo is clipped to the rounded corners, so search dropdowns can open past the edge. */}
          <div className="absolute inset-0 overflow-hidden rounded-3xl max-sm:rounded-[18px]">
            <img src="/images/demo/hero-dubai.jpg" alt="Dubai skyline at dusk with the Burj Khalifa" className="absolute inset-0 size-full object-cover" fetchPriority="high" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,14,20,.05)_0%,rgba(10,14,20,.25)_45%,rgba(10,14,20,.8)_100%)]" />
          </div>
          <div className="relative flex w-full flex-col gap-5 p-5 sm:p-10">
            <Pill tone="dark" className="self-start"><Ticket className="size-3.5 text-lime" />Booked direct with the operator</Pill>
            <h1 className="max-w-[16ch] text-[clamp(32px,5vw,58px)] leading-[1.04] font-extrabold">
              Dubai, Abu Dhabi and Kenya. <em className="text-lime not-italic">Booked direct.</em>
            </h1>
            <p className="max-w-[52ch] text-lg text-white/90">Tickets, desert safaris, airport pickups and full holidays from the team that runs them. Instant confirmation, no hidden fees.</p>
            <SearchBox destinations={dests.data ?? []} />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-3 border-b border-line py-6 min-[460px]:grid-cols-2 lg:grid-cols-5">
          {[
            [Zap, 'Instant confirmation', 'Voucher on your phone'],
            [RotateCcw, 'Free cancellation', 'Up to 24 h on most tours'],
            [ShieldCheck, 'Local operator', 'Our own teams in Dubai and Nairobi'],
            [Lock, 'Secure payment', 'Cards, Apple Pay, Google Pay'],
            [MessageCircle, 'Help 24/7', 'Chat or email, any time'],
          ].map(([I, t, s]) => {
            const Icon = I as typeof Zap;
            return (
              <div key={t as string} className="flex min-w-0 items-center gap-3">
                <span className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-lime-soft text-lime-d"><Icon className="size-[18px]" /></span>
                <span><b className="block font-display text-sm font-bold">{t as string}</b><small className="text-[12.5px] text-muted">{s as string}</small></span>
              </div>
            );
          })}
        </div>
      </div>

      <section className="py-11"><div className="wrap">
        <SectionHead title="Where to next?" sub="Two countries, one booking. Our own teams in Dubai and Nairobi." />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(dests.data ?? Array(4).fill(null)).map((d, i) =>
            d ? (
              <Link key={d.slug} to={`/things-to-do/${d.slug}`} className="group relative aspect-[4/5] overflow-hidden rounded-2xl text-white">
                <img src={img(d.heroImage)} alt={d.name} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-[1.04]" />
                <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgba(0,0,0,.72))]" />
                <Pill tone="white" className="absolute top-3 left-3">{d.country === 'AE' ? 'UAE' : 'Kenya'}</Pill>
                <div className="absolute right-4 bottom-3.5 left-4">
                  <b className="block font-display text-[21px] font-extrabold">{d.name}</b>
                  <small className="text-[13px] opacity-90">{d.activityCount} experiences{d.fromPrice ? <> · from <Price value={d.fromPrice} /></> : null}</small>
                </div>
              </Link>
            ) : <Skeleton key={i} className="aspect-[4/5]" />,
          )}
        </div>
      </div></section>

      <section className="bg-soft py-11"><div className="wrap">
        <SectionHead title="Best sellers in Dubai" sub="The experiences travellers book most." more={{ to: '/things-to-do/dubai', label: 'View all' }} />
        <div className="grid grid-cols-1 gap-[22px] sm:grid-cols-2 lg:grid-cols-4">
          {acts.loading && !acts.data ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-[4/3]" />) : best.map((a) => <ActivityCard key={a.id} a={a} />)}
        </div>
      </div></section>

      <section className="bg-char py-12 text-white"><div className="grid-cols-1 wrap grid items-center gap-9 lg:grid-cols-[0.9fr_1.6fr]">
        <div>
          <h2 className="text-[clamp(26px,3vw,38px)] leading-[1.1] font-extrabold">Your driver is already <em className="text-lime not-italic">waiting</em> at arrivals.</h2>
          <p className="mt-3 max-w-[46ch] text-[#c5ccc7]">Fixed prices, no surge. We track your flight, wait an hour for free and meet you with your name on a board.</p>
          <ul className="my-6 flex flex-col gap-3 text-[14.5px] text-[#e3e8e4]">
            <li className="flex items-center gap-2.5"><Plane className="size-[18px] text-lime" />Flight tracking on every airport pickup</li>
            <li className="flex items-center gap-2.5"><Hourglass className="size-[18px] text-lime" />60 min free waiting at airports, 15 min elsewhere</li>
            <li className="flex items-center gap-2.5"><RotateCcw className="size-[18px] text-lime" />Free cancellation up to 12 h before pickup</li>
          </ul>
          <Link to="/transfers" className={btnClass('lime')}>Book a transfer <ArrowRight className="size-[18px]" /></Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {(sample.data?.options ?? []).filter((o) => o.vehicleClass !== 'suv').slice(0, 3).map((v) => (
            <Link key={v.id} to="/transfers/dubai-airport-to-dubai-marina" className="flex flex-col overflow-hidden rounded-2xl bg-char2">
              <img src={img(v.image)} alt={v.models} loading="lazy" className="aspect-[16/10] w-full object-cover" />
              <div className="flex flex-col gap-1.5 px-4 pt-3.5 pb-4">
                <h3 className="text-[17px] font-bold">{v.name}</h3>
                <small className="text-[13px] text-[#aeb7b1]">{v.models}</small>
                <div className="flex gap-3.5 text-[13px] text-[#d5dbd7]">
                  <span className="inline-flex items-center gap-1"><Users className="size-[15px]" />{v.pax}</span>
                  <span className="inline-flex items-center gap-1"><Briefcase className="size-[15px]" />{v.bags}</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between"><small className="text-[#aeb7b1]">DXB → Marina</small><Price value={v.price} className="font-display text-[19px] font-extrabold" /></div>
              </div>
            </Link>
          ))}
        </div>
      </div></section>

      <section className="py-11"><div className="wrap">
        <div className="grid grid-cols-1 overflow-hidden rounded-3xl bg-[#2f2a1f] text-white md:grid-cols-[1.25fr_1fr]">
          <img src="/images/demo/mara-lion.jpg" alt="Lioness beside a safari vehicle in the Masai Mara" loading="lazy" className="size-full min-h-[240px] object-cover md:min-h-[380px]" />
          <div className="flex flex-col justify-center gap-3.5 bg-[linear-gradient(135deg,#3a3324,#232019)] p-6 md:p-10">
            <Pill tone="lime" className="self-start">Kenya</Pill>
            <h2 className="text-[clamp(26px,3vw,40px)] leading-[1.08] font-extrabold">The Great Migration, without the guesswork.</h2>
            <p className="text-[#dcd5c4]">Game drives in the Masai Mara, rhinos at Lake Nakuru, boat rides on Naivasha and slow days on Diani's white sand. Run by our team in Nairobi.</p>
            <Link to="/things-to-do/masai-mara" className={btnClass('lime') + ' mt-1.5 self-start'}>Explore Kenya <ArrowRight className="size-[18px]" /></Link>
          </div>
        </div>
      </div></section>

      <section className="bg-soft py-11"><div className="wrap">
        <SectionHead title="Holiday packages" sub="Hotels, transfers and tours in one price. Change anything before you pay." more={{ to: '/holiday-packages', label: 'All packages' }} />
        <div className="grid grid-cols-1 gap-[22px] sm:grid-cols-2 lg:grid-cols-3">
          {pkgs.loading && !pkgs.data ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-[380px]" />) : (pkgs.data ?? []).slice(0, 3).map((p) => <PackageCard key={p.id} p={p} />)}
        </div>
      </div></section>

      <GoogleReviewsSection />

      <section className="py-11"><div className="wrap">
        <SectionHead title="Why travellers book with Ola Voyage" />
        <div className="grid grid-cols-1 gap-4 rounded-[20px] bg-soft p-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [ShieldCheck, 'We run the trips', 'Our own drivers, guides and desks in Dubai and Nairobi.'],
            [Ticket, 'One price, all in', 'Taxes and fees shown up front. What you see is what you pay.'],
            [Smartphone, 'Everything on your phone', 'Vouchers, driver details and updates in one place.'],
            [Phone, 'Help that answers', 'Chat with us or email any time.'],
          ].map(([I, t, s]) => {
            const Icon = I as typeof Zap;
            return (
              <div key={t as string} className="flex flex-col gap-2 rounded-2xl bg-white p-5">
                <span className="grid size-11 place-items-center rounded-xl bg-lime-soft text-lime-d"><Icon className="size-5" /></span>
                <b className="font-display text-base font-bold">{t as string}</b>
                <p className="text-sm text-muted">{s as string}</p>
              </div>
            );
          })}
        </div>
      </div></section>
    </Layout>
  );
}
