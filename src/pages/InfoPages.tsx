// About, contact and policy pages. Policy wording is a first draft for Ola Voyage to review with its lawyer.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { btnClass } from '@/components/ui';
import { BUSINESS, waLink } from '@/lib/business';
import { useTitle } from '@/lib/useAsync';

function Page({ title, children, updated }: { title: string; children: ReactNode; updated?: string }) {
  useTitle(`${title} · Ola Voyage`);
  return (
    <Layout>
      <article className="wrap max-w-[780px] py-10 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:mb-1.5 [&_p]:mb-3 [&_p]:text-ink2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-ink2">
        <h1 className="text-[clamp(28px,4vw,40px)] font-extrabold">{title}</h1>
        {updated && <p className="text-sm text-muted">Last updated {updated}</p>}
        {children}
      </article>
    </Layout>
  );
}

export function About() {
  return (
    <Page title="About Ola Voyage">
      <p className="mt-4 text-lg">{BUSINESS.legalName} is a Dubai tour operator. We run tours, transfers and holidays in the United Arab Emirates and Kenya, with our own teams in Dubai and Nairobi.</p>
      <p>When you book with us you book with the people who operate your trip: the drivers who pick you up, the team that runs the desert camp and the guides who know where the lions were this morning. That's why we can confirm most tours instantly and answer WhatsApp messages at any hour.</p>
      <h2>What we do</h2>
      <ul>
        <li>Tours and attraction tickets in Dubai and Abu Dhabi</li>
        <li>Private transfers in Dubai, Abu Dhabi and Nairobi: airport, city, inter-city and cars with driver by the half or full day</li>
        <li>Safaris in the Masai Mara, Lake Nakuru and Lake Naivasha</li>
        <li>Holiday packages with hotels, transfers and tours in one price</li>
      </ul>
      <h2>Company details</h2>
      <p>{BUSINESS.legalName}, {BUSINESS.address}. Email {BUSINESS.email}.</p>
    </Page>
  );
}

export function Contact() {
  return (
    <Page title="Help and contact">
      <p className="mt-4">We answer {BUSINESS.hours.toLowerCase()}. For anything about a booking, have your booking number (OV-…) ready.</p>
      <div className="grid-cols-1 mt-6 grid gap-3 sm:grid-cols-2">
        <a href={waLink('Hi Ola Voyage,')} target="_blank" rel="noreferrer" className="flex items-start gap-3 rounded-2xl border border-line p-5 hover:border-ink2"><MessageCircle className="size-6 text-lime-d" /><span><b className="block">WhatsApp</b><span className="text-sm text-muted">{BUSINESS.phoneDisplay} · fastest answer</span></span></a>
        <a href={`tel:+${BUSINESS.whatsapp}`} className="flex items-start gap-3 rounded-2xl border border-line p-5 hover:border-ink2"><Phone className="size-6 text-lime-d" /><span><b className="block">Call</b><span className="text-sm text-muted">{BUSINESS.phoneDisplay}</span></span></a>
        <a href={`mailto:${BUSINESS.bookingsEmail}`} className="flex items-start gap-3 rounded-2xl border border-line p-5 hover:border-ink2"><Mail className="size-6 text-lime-d" /><span><b className="block">Email</b><span className="text-sm text-muted">{BUSINESS.bookingsEmail}</span></span></a>
        <div className="flex items-start gap-3 rounded-2xl border border-line p-5"><MapPin className="size-6 text-lime-d" /><span><b className="block">Office</b><span className="text-sm text-muted">{BUSINESS.address}</span></span></div>
      </div>
      <h2>Your bookings</h2>
      <p>See vouchers, pay or cancel in <Link to="/bookings" className="font-semibold text-lime-d underline">My bookings</Link>. Log in with the email you booked with.</p>
    </Page>
  );
}

export function CancellationPolicy() {
  return (
    <Page title="Cancellation and refund policy" updated="28 November 2026">
      <h2>Tours and tickets</h2>
      <ul>
        <li>Most tours: free cancellation up to 24 hours before the start time. The exact rule is shown on each tour and on your voucher.</li>
        <li>Some tickets (for example Museum of the Future) are non-refundable once booked. This is shown before you pay.</li>
        <li>Kenya safaris: free cancellation up to 48 hours before.</li>
        <li>No-shows and late cancellations are not refunded.</li>
      </ul>
      <h2>Transfers</h2>
      <ul>
        <li>Free cancellation up to 12 hours before pickup.</li>
        <li>Airport pickups include 60 minutes of free waiting after landing; other pickups 15 minutes.</li>
      </ul>
      <h2>Holiday packages</h2>
      <ul>
        <li>Hotels are confirmed by our team within 24 hours of payment. If we can't confirm, we offer an alternative or refund you in full.</li>
        <li>Free cancellation up to 15 days before arrival; 50% charge from 14 to 7 days; no refund within 7 days.</li>
      </ul>
      <h2>How refunds work</h2>
      <p>Refunds go back to the card or wallet you paid with, through our payment provider Nomod, usually within 5 to 10 working days. Request a cancellation in My bookings or message us on WhatsApp.</p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms of use" updated="28 November 2026">
      <p className="mt-4">These terms apply when you use olavoyage.ae or book with {BUSINESS.legalName} ("Ola Voyage", "we").</p>
      <h2>Bookings</h2>
      <ul>
        <li>A booking is confirmed when payment is received and we send your confirmation. Items marked "on request" are confirmed by our team within 24 hours, or refunded in full.</li>
        <li>Prices are in UAE dirhams and include VAT. Prices shown in other currencies are estimates; your card is charged in the currency shown at checkout.</li>
        <li>You must give correct guest names, contact details and pickup information.</li>
      </ul>
      <h2>On the day</h2>
      <ul>
        <li>Be ready at the pickup point at the time on your voucher. Pickup windows can vary by up to 30 minutes because of traffic.</li>
        <li>Suppliers may change or cancel an activity for weather or safety. We will offer another date or a full refund.</li>
      </ul>
      <h2>Liability</h2>
      <p>We are responsible for arranging the services you booked with care. We are not liable for losses caused by events outside our control. Travel insurance is recommended.</p>
      <h2>Law</h2>
      <p>These terms are governed by the laws of the Emirate of Dubai and the federal laws of the UAE.</p>
    </Page>
  );
}

export function Privacy() {
  return (
    <Page title="Privacy policy" updated="28 November 2026">
      <p className="mt-4">This policy explains what {BUSINESS.legalName} collects when you use olavoyage.ae and why.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Your email (to log you in and send vouchers), name, mobile number and country.</li>
        <li>Trip details: dates, guests, pickup addresses, flight numbers and special requests.</li>
        <li>Payment status from Nomod. We never see or store your card details.</li>
        <li>With your consent, analytics and advertising cookies (Google, Meta and others set up by our marketing team).</li>
      </ul>
      <h2>Who sees it</h2>
      <p>Our operations team, and the drivers, guides and hotels who deliver your booking, only as far as they need it. We don't sell your data.</p>
      <h2>Your choices</h2>
      <p>You can ask us to see, correct or delete your data by emailing {BUSINESS.email}. You can change cookie choices at any time by clearing this site's cookies.</p>
    </Page>
  );
}

export function NotFound() {
  useTitle('Page not found · Ola Voyage');
  return (
    <Layout>
      <div className="wrap flex flex-col items-center gap-4 py-20 text-center">
        <p className="font-display text-6xl font-extrabold text-lime">404</p>
        <h1 className="text-2xl font-extrabold">We couldn't find that page</h1>
        <p className="text-muted">It may have moved, or the link has a typo.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/things-to-do" className={btnClass('lime')}>Things to do</Link>
          <Link to="/transfers" className={btnClass('line')}>Transfers</Link>
        </div>
      </div>
    </Layout>
  );
}
