# OlaVoyage.ae: B2C website (handoff, 28 Nov 2026)

Start here. This records what was decided and built, and what is next.

## 1. Decisions
- **olavoyage.ae** sells transfers, tours/tickets and ready holiday packages **directly to travellers** coming to the **UAE and Kenya**.
- **Ola Voyage Tourism LLC** is already an office in ClickUrTrip with its own accounting. It **bills the traveller directly**: no agent layer (unlike VizaCafe, which ClickUrTrip bills as an agent). B2B agents already receive Ola Voyage invoices but know the brand as ClickUrTrip, so a traveller brand doesn't clash.
- **Bubble (ClickUrTrip, `clickurquote`) is the only database.** Staff keep working there.
- **Same stack as VizaCafe:** React + Vite + Tailwind on a Cloudflare Worker (`worker/`, `functions/_lib/`), started as a copy of the VizaCafe code with the visa parts removed.
- **Payments: Nomod** (card, Apple Pay, Google Pay), via the app's existing "Nomod Payment - Create Checkout" call.
- **Design:** approved 28 Nov. Modelled on Rayna Tours (catalogue, activity page), Thrillophilia (packages, itinerary) and Blacklane (transfers). Fonts Plus Jakarta Sans + Inter. Green = the logo's **#B0CB21** everywhere (`#5F6F10` for small text so it stays readable). Transfer pages use Dubai road photos.
- **No ClickUrTrip branding** anywhere a traveller sees it (emails, vouchers, payment pages).

## 2. Pages
| Address | Page |
|---|---|
| `/` | Home: search (tours / transfers / packages), destinations, best sellers, transfer band, Kenya, packages |
| `/things-to-do`, `/things-to-do/<city>` | Listing with search, category chips, deals, sort |
| `/things-to-do/<city>/<slug>` | Activity: gallery, options, transfer choice, calendar, time slots, live price, add to cart / book now |
| `/transfers`, `/transfers/<route>` | Transfer search and SEO route pages: car classes, price per car |
| `/holiday-packages`, `/holiday-packages/<slug>` | Packages and package page: itinerary, hotels, rooms picker, live price |
| `/cart`, `/checkout` | Cart (in the browser) → email-code login → guest and pickup details → coupon → Nomod |
| `/payment/return` | Checks the payment, shows the confirmation |
| `/bookings`, `/bookings/<id>` | My bookings, vouchers, pay now, cancel |
| `/about`, `/contact`, `/cancellation-policy`, `/terms`, `/privacy` | Info pages (policy text is a first draft for legal review) |
| `/admin` | SEO and marketing panel (same as VizaCafe) |

## 3. SEO (everything VizaCafe has, adapted)
- Per-page title, description, canonical, hreflang, Open Graph/Twitter, and readable content in the HTML (`functions/_lib/seo.ts`).
- Structured data: TravelAgency + WebSite (with search) on home; Product + AggregateOffer (+ rating when real) + FAQPage on activities; TouristTrip on packages; TaxiService on transfer routes; BreadcrumbList and ItemList on listings.
- `robots.txt`, sitemap index (pages + images), `llms.txt`, AI-bot switches, www → apex 301, real 404s logged in admin, redirects (301/302/410).
- `/admin`: global SEO, tracking (GA4, GTM, Google Ads, Meta, Clarity, Bing, Pinterest) with consent banner, verification tags, per-page overrides for every city, activity, package and route, redirects, 404 log, history with undo, leads.
- Tracking events: `view_item`, `search`, `add_to_cart`, `begin_checkout`, `login`, `add_payment_info`, `purchase` (once per booking, AED), `generate_lead`.

## 4. Status (28 Nov)
- [x] Design approved; logo green and Dubai transfer photos applied
- [x] Whole site built and working end to end on **sample data** (login code `123456`, coupon `OLA10`)
- [x] Server-side SEO, sitemaps, admin panel
- [ ] GitHub repo `clickurtrip/olavoyage` (the user creates it; then push this code)
- [x] D1 `olavoyage-admin` created and connected (28 Nov)
- [ ] Cloudflare: Worker `olavoyage`, secrets, domain olavoyage.ae
- [ ] Bubble `ov_*` workflows on test (`docs/bubble-endpoints.md`), then switch them on one by one in `BUBBLE_LIVE`
- [ ] Nomod keys + webhook; ZeptoMail sender for olavoyage.ae
- [ ] Content in Bubble: photos for the Kenya activities, published Tour Packages with photos, real reviews, own fleet photos
- [ ] Go live

## 5. Open questions for the user
1. Kenya: invoiced by Ola Voyage (UAE) or a Kenya office? Charge Kenya trips in USD through Nomod?
2. Display currency default: USD by visitor region (built) or AED?
3. Packages: pay in full then staff confirm (built), or enquiry first?
4. Rayna tours: live slots and instant confirmation, or "on request" first?
5. VAT treatment (full price or margin; Kenya services sold by a UAE company): accountant.
6. Agent emails logging in on Ola Voyage: allow at B2C prices (built) or send to ClickUrTrip?

## 6. How the user wants work done (carried over from VizaCafe)
- Plain language; the user is not a programmer.
- Design first, build after approval.
- Bubble changes on **test** first; live only after the user confirms. Never delete without listing and asking.
- Keep Bubble WU low: cache, no polling, no duplicate calls.
- New Bubble pages/reusables: ask the user to create them (responsive) first.

## To do after go-live (agreed 30 Nov)
**Activity times** (don't build until activities are live):
- Ticket only: no slot → start = opening, end = closing; with slot → start = slot, end = slot + duration (set the line's Slot too).
- SIC pickup times, 2 levels: activity-level default list (set once by staff, common to all rates) + rate-level list that can
  override/add, with one marked default. Guest picks pickup **and** return time together.
- Private: pickup between opening and (closing − 1 h transfer − 1 h); with slot, pickup at least 1 h before the slot,
  return at slot + duration.
- Find where ClickUrTrip keeps pickup/drop times (service / individual booking) and fill them.
Then add services one by one: transfers, packages, Kenya.
