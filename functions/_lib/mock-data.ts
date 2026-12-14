// Sample catalogue used until the Bubble ov_* endpoints exist (and by `npm run dev`).
// Names follow the real ClickUrTrip records; prices are SAMPLES in AED, VAT included.
import type { ActivityDetail, ActivityOption, Category, Destination, PackageDetail, Place, TransferChoice } from '../../shared/types';

const IMG = '/images/demo';
const aed = (amount: number) => ({ amount, currency: 'AED' });

export const MOCK_RATES = { AED: 1, USD: 0.2723, EUR: 0.2575, GBP: 0.216, INR: 23.65, KES: 35.15, SAR: 1.0211 };

export const DESTINATIONS: Destination[] = [
  { slug: 'dubai', name: 'Dubai', country: 'AE', countryName: 'United Arab Emirates', heroImage: `${IMG}/city-dubai.jpg`, tagline: 'Desert safaris, Burj Khalifa, dhow cruises and theme parks.', activityCount: 0 },
  { slug: 'abu-dhabi', name: 'Abu Dhabi', country: 'AE', countryName: 'United Arab Emirates', heroImage: `${IMG}/city-abu-dhabi.jpg`, tagline: 'Sheikh Zayed Grand Mosque, Yas Island and Ferrari World.', activityCount: 0 },
  { slug: 'masai-mara', name: 'Masai Mara', country: 'KE', countryName: 'Kenya', heroImage: `${IMG}/city-masai-mara.jpg`, tagline: 'Big Five game drives and the Great Migration.', activityCount: 0 },
  { slug: 'nairobi', name: 'Nairobi', country: 'KE', countryName: 'Kenya', heroImage: `${IMG}/city-nairobi.jpg`, tagline: 'Day trips to Lake Nakuru and Lake Naivasha.', activityCount: 0 },
];

export const CATEGORIES: Category[] = [
  { slug: 'desert-safari', name: 'Desert safaris' },
  { slug: 'attractions', name: 'Attractions and tickets' },
  { slug: 'cruises', name: 'Cruises' },
  { slug: 'theme-parks', name: 'Theme and water parks' },
  { slug: 'city-tours', name: 'City tours' },
  { slug: 'wildlife', name: 'Wildlife safaris' },
];

const NONE: TransferChoice = { id: 'none', label: 'Ticket only', extra: aed(0), per: 'person' };
const SHARED = (n: number): TransferChoice => ({ id: 'shared', label: 'Shared transfer', extra: aed(n), per: 'person' });
const PRIVATE = (n: number, seats = 6): TransferChoice => ({ id: 'private', label: 'Private car', extra: aed(n), per: 'vehicle', seats });
const SHARED_INCL: TransferChoice = { id: 'shared', label: 'Shared transfer included', extra: aed(0), per: 'person' };

const opt = (id: string, name: string, adult: number, child: number, features: string[], transfers: TransferChoice[], extra: Partial<ActivityOption> = {}): ActivityOption => ({
  id, name, adult: aed(adult), child: aed(child), features, transfers, timed: false, ...extra,
});

type Seed = Omit<ActivityDetail, 'fromPrice' | 'related' | 'citySlug' | 'cityName' | 'country' | 'categorySlug' | 'category'> & { city: string; cat: string };

const DUBAI_KNOW = ['Carry the passport or Emirates ID of the lead guest.', 'Children must be with an adult at all times.'];
const CANCEL_24 = 'Free cancellation up to 24 hours before the start time. Later cancellations and no-shows are not refunded.';

const SEEDS: Seed[] = [
  {
    id: 'act_burj', slug: 'burj-khalifa-at-the-top', city: 'dubai', cat: 'attractions', name: 'Burj Khalifa At the Top, Levels 124 & 125',
    image: `${IMG}/burj-top.jpg`, gallery: [`${IMG}/burj-top.jpg`, `${IMG}/burj-view.jpg`, `${IMG}/burj-night.jpg`, `${IMG}/hero-dubai.jpg`],
    duration: '1.5 h', rating: 4.9, reviews: 1240, instant: true, freeCancellation: true, hotelPickup: false, badge: 'Best seller', popular: true,
    wasPrice: aed(205),
    description: "Ride one of the world's fastest lifts to the observation decks on levels 124 and 125 of the world's tallest building. Look out over Downtown Dubai, the Dubai Fountain and the desert beyond, with telescopes and a multimedia gallery on the way up.",
    highlights: ['Views across Dubai from 456 m', 'Fast lift at 10 m per second', 'Sunset tickets during prime hours'],
    inclusions: ['Entry to levels 124 and 125', 'Multimedia presentation', 'Telescopes on the deck'],
    exclusions: ['Level 148 (choose the Sky option)', 'Hotel pickup (add a transfer)', 'Food and drinks'],
    knowBefore: ['Arrive 20 minutes before your time slot at Dubai Mall, lower ground floor.', ...DUBAI_KNOW, 'Children under 4 enter free.'],
    cancellation: CANCEL_24, address: 'The Dubai Mall, Downtown Dubai', languages: 'English, Arabic', timing: '09:00 to 23:00',
    options: [
      opt('opt_burj_np', 'Levels 124 & 125 · Non-prime hours', 169, 135, ['Before 15:30 or after 18:30', 'Mobile ticket'], [NONE, SHARED(45), PRIVATE(180)], { timed: true, wasAdult: aed(205) }),
      opt('opt_burj_p', 'Levels 124 & 125 · Prime hours (sunset)', 249, 199, ['15:30 to 18:30', 'Best light for photos'], [NONE, SHARED(45), PRIVATE(180)], { timed: true }),
      opt('opt_burj_sky', 'At the Top SKY · Level 148', 549, 549, ['Private lounge', 'Refreshments', 'Guided tour'], [NONE, PRIVATE(180)], { timed: true }),
    ],
    ages: { childFrom: 4, childTo: 11, infantTo: 3, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [
      { q: 'Which time is best?', a: 'Prime hours (15:30 to 18:30) cover sunset and sell out first. Book a few days ahead in winter.' },
      { q: 'Do I need to print the ticket?', a: 'No. Show the e-voucher on your phone at the entrance.' },
    ],
  },
  {
    id: 'act_safari', slug: 'evening-desert-safari', city: 'dubai', cat: 'desert-safari', name: 'Evening Desert Safari with BBQ Dinner & Live Shows',
    image: `${IMG}/desert.jpg`, gallery: [`${IMG}/desert.jpg`, `${IMG}/desert-fire.jpg`, `${IMG}/desert-dance.jpg`, `${IMG}/desert-henna.jpg`, `${IMG}/dhow-dinner.jpg`],
    duration: '6 h', rating: 4.8, reviews: 3018, instant: true, freeCancellation: true, hotelPickup: true, badge: 'Likely to sell out', popular: true,
    wasPrice: aed(195),
    description: "Leave the city in a 4x4 and head into the red dunes of Lahbab. Your driver takes you dune bashing at golden hour, then you stop for photos at sunset before arriving at a Bedouin-style camp. Ride a camel, try sandboarding and henna, then sit down to a BBQ buffet with Tanoura, belly dance and fire shows.",
    highlights: ['30 minutes of dune bashing', 'Sunset photo stop', 'BBQ dinner with live shows'],
    inclusions: ['Pickup and drop-off from Dubai hotels', 'Dune bashing in a 4x4', 'BBQ dinner with vegetarian options', 'Water, soft drinks, tea and coffee', 'Camel ride, sandboarding and henna'],
    exclusions: ['Quad bike (Premium option)', 'Alcoholic drinks', 'Tips for the driver'],
    knowBefore: ['Pickup is between 14:30 and 15:30; the driver calls 30 minutes before.', 'Dune bashing is not suitable for pregnant guests, babies or people with back problems.', 'Wear comfortable clothes and closed shoes.'],
    cancellation: CANCEL_24, address: 'Lahbab desert, Dubai', languages: 'English, Arabic, Hindi', timing: '15:00 to 21:00',
    options: [
      opt('opt_safari_std', 'Standard Safari · Shared 4x4', 145, 115, ['Dune bashing 30 min', 'BBQ buffet', 'Camel ride'], [SHARED_INCL, PRIVATE(350)], { wasAdult: aed(195) }),
      opt('opt_safari_prem', 'Premium Safari · VIP seating + quad bike', 240, 190, ['Everything in Standard', '20 min quad bike', 'Front-row majlis'], [SHARED_INCL, PRIVATE(350)], { wasAdult: aed(300) }),
      opt('opt_safari_morn', 'Morning Safari · Sandboarding', 130, 105, ['08:00 to 12:00', 'Sandboarding', 'No dinner'], [SHARED_INCL, PRIVATE(300)]),
    ],
    ages: { childFrom: 3, childTo: 11, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [
      { q: 'Is it safe for children?', a: 'Yes, from 3 years. Tell us at checkout and the driver will keep the dune drive gentle.' },
      { q: 'Is there vegetarian food?', a: 'Yes. The buffet always has vegetarian and Jain-friendly dishes.' },
    ],
  },
  {
    id: 'act_dhow', slug: 'dhow-cruise-dubai-marina', city: 'dubai', cat: 'cruises', name: 'Dhow Cruise Dinner at Dubai Marina',
    image: `${IMG}/dhow.jpg`, gallery: [`${IMG}/dhow.jpg`, `${IMG}/dhow-dinner.jpg`, `${IMG}/hero-dubai.jpg`],
    duration: '2 h', rating: 4.7, reviews: 870, instant: true, freeCancellation: true, hotelPickup: true, popular: true,
    description: 'A two-hour cruise on a traditional wooden dhow past the towers of Dubai Marina and JBR, with an international buffet dinner and a Tanoura show on board.',
    highlights: ['Marina skyline at night', 'International buffet', 'Tanoura dance show'],
    inclusions: ['2-hour cruise', 'Buffet dinner', 'Water and soft drinks', 'Live entertainment'],
    exclusions: ['Alcoholic drinks', 'Hotel transfer (unless chosen)'],
    knowBefore: ['Boarding at Dubai Marina Mall jetty from 19:30.', 'Smart casual dress.'],
    cancellation: CANCEL_24, address: 'Dubai Marina Mall jetty', languages: 'English', timing: '20:00 to 22:00',
    options: [
      opt('opt_dhow_std', 'Standard deck', 99, 75, ['Lower deck seating', 'Buffet dinner'], [NONE, SHARED(40), PRIVATE(160)]),
      opt('opt_dhow_up', 'Upper deck · window table', 149, 110, ['Open-air upper deck', 'Welcome drink'], [NONE, SHARED(40), PRIVATE(160)]),
    ],
    ages: { childFrom: 4, childTo: 11, infantTo: 3, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [],
  },
  {
    id: 'act_motf', slug: 'museum-of-the-future', city: 'dubai', cat: 'attractions', name: 'Museum of the Future Entry Ticket',
    image: `${IMG}/motf.jpg`, gallery: [`${IMG}/motf.jpg`, `${IMG}/motf-in.jpg`],
    duration: '2 h', rating: 4.9, reviews: 655, instant: true, freeCancellation: false, hotelPickup: false, badge: 'New',
    description: 'Step inside the torus-shaped landmark on Sheikh Zayed Road and walk through five floors of immersive exhibits about life in 2071: space, climate, wellness and tomorrow’s cities.',
    highlights: ['Five immersive floors', 'One of the most photographed buildings in the world'],
    inclusions: ['General admission', 'All exhibitions'], exclusions: ['Transfers', 'Food and drinks'],
    knowBefore: ['Timed entry: arrive within your slot.', 'Tickets are non-refundable.'],
    cancellation: 'Non-refundable once booked.', address: 'Sheikh Zayed Road, Trade Centre', languages: 'English, Arabic', timing: '10:00 to 21:30',
    options: [opt('opt_motf', 'General admission', 149, 149, ['Timed entry', 'Mobile ticket'], [NONE, PRIVATE(150)], { timed: true })],
    ages: { childFrom: 3, childTo: 11, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [],
  },
  {
    id: 'act_aqua', slug: 'atlantis-aquaventure-waterpark', city: 'dubai', cat: 'theme-parks', name: 'Atlantis Aquaventure Waterpark',
    image: `${IMG}/aqua.jpg`, gallery: [`${IMG}/aqua.jpg`, `${IMG}/aqua-night.jpg`],
    duration: 'Full day', rating: 4.8, reviews: 1902, instant: true, freeCancellation: true, hotelPickup: false, popular: true, wasPrice: aed(349),
    description: 'The world’s largest waterpark on Palm Jumeirah: record-breaking slides, a lazy river through the park and a private beach.',
    highlights: ['105 slides and attractions', 'Private beach access'], inclusions: ['Full-day entry', 'Beach access'], exclusions: ['Lockers and towels', 'Transfers unless chosen'],
    knowBefore: ['Children must be over 1.2 m for most slides.'], cancellation: CANCEL_24, address: 'Atlantis The Palm, Palm Jumeirah', timing: '10:00 to 18:00',
    options: [opt('opt_aqua', 'Full-day pass', 315, 280, ['All slides', 'Beach'], [NONE, SHARED(60), PRIVATE(200)], { wasAdult: aed(349) })],
    ages: { childFrom: 3, childTo: 11, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [],
  },
  {
    id: 'act_gv', slug: 'global-village', city: 'dubai', cat: 'attractions', name: 'Global Village Entry Ticket',
    image: `${IMG}/gv.jpg`, gallery: [`${IMG}/gv.jpg`, `${IMG}/gv2.jpg`],
    duration: '4 h', rating: 4.6, reviews: 980, instant: true, freeCancellation: true, hotelPickup: false,
    description: 'Pavilions from 90 cultures, street food from around the world, rides and nightly shows. Open from late October to May.',
    highlights: ['90 culture pavilions', 'Fireworks on weekends'], inclusions: ['Entry ticket'], exclusions: ['Rides (pay inside)', 'Transfers unless chosen'],
    knowBefore: ['Closed on Mondays except public holidays.'], cancellation: CANCEL_24, address: 'Sheikh Mohammed Bin Zayed Rd, Dubailand', timing: '16:00 to 00:00',
    options: [opt('opt_gv', 'Any-day entry', 25, 25, ['Valid Sun to Wed'], [NONE, SHARED(50), PRIVATE(170)])],
    ages: { childFrom: 3, childTo: 11, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [1], minPax: 1, faqs: [],
  },
  {
    id: 'act_baa', slug: 'inside-burj-al-arab-tour', city: 'dubai', cat: 'attractions', name: 'Inside Burj Al Arab Guided Tour',
    image: `${IMG}/burjarab.jpg`, gallery: [`${IMG}/burjarab.jpg`, `${IMG}/burjarab-in.jpg`],
    duration: '1.5 h', rating: 4.7, reviews: 312, instant: true, freeCancellation: true, hotelPickup: false,
    description: 'A 90-minute guided walk through the sail-shaped hotel: the atrium, a royal suite replica and the story of how it was built on its own island.',
    highlights: ['Royal suite replica', 'Atrium and gold interiors'], inclusions: ['Guided tour', 'Welcome drink'], exclusions: ['Meals'],
    knowBefore: ['Smart casual dress code.'], cancellation: CANCEL_24, address: 'Burj Al Arab, Umm Suqeim', timing: '09:30 to 18:30',
    options: [opt('opt_baa', 'Guided tour', 249, 199, ['90 minutes', 'English guide'], [NONE, PRIVATE(170)], { timed: true })],
    ages: { childFrom: 4, childTo: 11, infantTo: 3, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [],
  },
  {
    id: 'act_ad_city', slug: 'abu-dhabi-city-tour', city: 'abu-dhabi', cat: 'city-tours', name: 'Abu Dhabi City Tour with Sheikh Zayed Grand Mosque',
    image: `${IMG}/mosque.jpg`, gallery: [`${IMG}/mosque.jpg`, `${IMG}/qasr.jpg`, `${IMG}/yas.jpg`],
    duration: 'Full day', rating: 4.8, reviews: 512, instant: true, freeCancellation: true, hotelPickup: true, popular: true,
    description: 'A full day from Dubai: the Sheikh Zayed Grand Mosque, Qasr Al Watan presidential palace, the Corniche and a photo stop at Ferrari World on Yas Island.',
    highlights: ['Sheikh Zayed Grand Mosque', 'Qasr Al Watan', 'Corniche and Yas Island'],
    inclusions: ['Pickup from Dubai or Abu Dhabi hotels', 'English-speaking guide', 'Water'], exclusions: ['Lunch', 'Qasr Al Watan ticket (optional)'],
    knowBefore: ['Modest dress for the mosque: arms and legs covered; women need a headscarf.'], cancellation: CANCEL_24, languages: 'English, Hindi', timing: '08:00 to 18:00',
    options: [opt('opt_adct_sh', 'Shared tour from Dubai', 185, 150, ['Small group', 'Hotel pickup'], [SHARED_INCL]), opt('opt_adct_pr', 'Private tour from Dubai', 690, 0, ['Car for up to 6', 'Your own guide'], [{ ...PRIVATE(0), label: 'Private car included' }], { description: 'Price per car', perVehicle: true, seats: 6 })],
    ages: { childFrom: 3, childTo: 11, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [],
  },
  {
    id: 'act_ferrari', slug: 'ferrari-world-abu-dhabi', city: 'abu-dhabi', cat: 'theme-parks', name: 'Ferrari World Abu Dhabi',
    image: `${IMG}/ferrari.jpg`, gallery: [`${IMG}/ferrari.jpg`, `${IMG}/yas.jpg`],
    duration: 'Full day', rating: 4.7, reviews: 744, instant: true, freeCancellation: true, hotelPickup: false,
    description: 'Ride Formula Rossa, the world’s fastest roller coaster, plus 40 more rides and shows under the iconic red roof on Yas Island.',
    highlights: ['Formula Rossa: 0 to 240 km/h in 4.9 s'], inclusions: ['Full-day entry'], exclusions: ['Transfers unless chosen', 'Food'],
    knowBefore: ['Some rides have height limits.'], cancellation: CANCEL_24, address: 'Yas Island, Abu Dhabi', timing: '11:00 to 20:00',
    options: [opt('opt_ferrari', 'One-day pass', 345, 345, ['All rides'], [NONE, SHARED(120), PRIVATE(450)])],
    ages: { childFrom: 3, childTo: 11, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [],
  },
  {
    id: 'act_mara_drive', slug: 'full-day-masai-mara-game-drive', city: 'masai-mara', cat: 'wildlife', name: 'Full-day Masai Mara Game Drive',
    image: `${IMG}/mara-lion.jpg`, gallery: [`${IMG}/mara-lion.jpg`, `${IMG}/mara-jeep.jpg`, `${IMG}/mara-zebra.jpg`],
    duration: 'Full day', rating: 4.9, reviews: 204, instant: false, freeCancellation: true, hotelPickup: true, badge: 'Migration season', popular: true,
    description: 'A full day in a pop-up-roof 4x4 with an expert driver-guide, tracking lions, elephants and, from July to October, the wildebeest crossing the Mara River. Picnic lunch in the reserve.',
    highlights: ['Big Five territory', 'Mara River crossings in season', 'Picnic lunch in the bush'],
    inclusions: ['Pickup from Mara camps and lodges', '4x4 with pop-up roof', 'Driver-guide', 'Picnic lunch and water'],
    exclusions: ['Park entry fee (paid at the gate)', 'Tips'],
    knowBefore: ['Park fees are paid in cash or card at the gate.', 'Confirmed by our Nairobi team within 24 hours.'],
    cancellation: 'Free cancellation up to 48 hours before.', address: 'Masai Mara National Reserve', languages: 'English, Swahili', timing: '06:30 to 17:30',
    options: [opt('opt_mara_sh', 'Shared 4x4 (up to 6)', 640, 480, ['Window seat', 'Picnic lunch'], [SHARED_INCL]), opt('opt_mara_pr', 'Private 4x4', 1950, 0, ['Your own vehicle and guide'], [{ ...PRIVATE(0, 6), label: 'Private 4x4 included' }], { description: 'Price per vehicle', perVehicle: true, seats: 6 })],
    ages: { childFrom: 5, childTo: 11, infantTo: 4, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 1, faqs: [],
  },
  {
    id: 'act_nakuru', slug: 'lake-nakuru-national-park-safari', city: 'nairobi', cat: 'wildlife', name: 'Lake Nakuru National Park Day Safari from Nairobi',
    image: `${IMG}/mara-zebra.jpg`, gallery: [`${IMG}/mara-zebra.jpg`, `${IMG}/mara-jeep.jpg`],
    duration: 'Full day', rating: 4.8, reviews: 118, instant: false, freeCancellation: true, hotelPickup: true,
    description: 'Kenya’s rhino sanctuary in the Great Rift Valley: black and white rhinos, Rothschild giraffes and flocks of flamingos on the alkaline lake. Pickup from Nairobi hotels.',
    highlights: ['Black and white rhinos', 'Rift Valley viewpoint'], inclusions: ['Nairobi hotel pickup', '4x4 game drive', 'Lunch'], exclusions: ['Park fees'],
    knowBefore: ['Early start: pickup at 06:30.'], cancellation: 'Free cancellation up to 48 hours before.', languages: 'English, Swahili', timing: '06:30 to 19:00',
    options: [opt('opt_nakuru', 'Shared safari van', 640, 480, ['Pop-up roof van'], [SHARED_INCL])],
    ages: { childFrom: 3, childTo: 17, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 2, faqs: [],
  },
  {
    id: 'act_naivasha', slug: 'lake-naivasha-boat-ride', city: 'nairobi', cat: 'wildlife', name: 'Lake Naivasha Boat Ride & Crescent Island Walk',
    image: `${IMG}/mara-jeep.jpg`, gallery: [`${IMG}/mara-jeep.jpg`, `${IMG}/mara-zebra.jpg`],
    duration: '8 h', rating: 4.7, reviews: 96, instant: false, freeCancellation: true, hotelPickup: true,
    description: 'Cruise among hippos and fish eagles on Lake Naivasha, then walk with giraffes and zebras on Crescent Island.',
    highlights: ['Hippos up close', 'Walking safari'], inclusions: ['Nairobi pickup', 'Boat ride', 'Crescent Island entry'], exclusions: ['Lunch'],
    knowBefore: ['Life jackets provided.'], cancellation: 'Free cancellation up to 48 hours before.', languages: 'English, Swahili', timing: '07:00 to 17:00',
    options: [opt('opt_naivasha', 'Shared day trip', 520, 390, ['Boat ride 1 h', 'Island walk'], [SHARED_INCL])],
    ages: { childFrom: 3, childTo: 10, infantTo: 2, childAllowed: true, infantAllowed: true }, closedWeekdays: [], minPax: 2, faqs: [],
  },
];

export const ACTIVITIES: ActivityDetail[] = SEEDS.map((s) => {
  const dest = DESTINATIONS.find((d) => d.slug === s.city)!;
  const cat = CATEGORIES.find((c) => c.slug === s.cat)!;
  const from = Math.min(...s.options.map((o) => o.adult.amount));
  const { city: _c, cat: _k, ...rest } = s;
  return {
    ...rest,
    citySlug: dest.slug, cityName: dest.name, country: dest.country, category: cat.name, categorySlug: cat.slug,
    fromPrice: aed(from), related: [],
  };
});
for (const d of DESTINATIONS) {
  const list = ACTIVITIES.filter((a) => a.citySlug === d.slug);
  d.activityCount = list.length;
  d.fromPrice = list.length ? aed(Math.min(...list.map((a) => a.fromPrice.amount))) : undefined;
}

// ---------- Transfers ----------

/** Each place belongs to a pricing zone (ClickUrTrip: Area → Transfer Rates by pickup/drop area). */
export const PLACES: (Place & { zone: string })[] = [
  { id: 'pl_dxb_t1', name: 'Dubai Airport (DXB) Terminal 1', code: 'DXB', type: 'airport', city: 'Dubai', country: 'AE', zone: 'dxb' },
  { id: 'pl_dxb_t3', name: 'Dubai Airport (DXB) Terminal 3', code: 'DXB', type: 'airport', city: 'Dubai', country: 'AE', zone: 'dxb' },
  { id: 'pl_dwc', name: 'Dubai World Central Airport (DWC)', code: 'DWC', type: 'airport', city: 'Dubai', country: 'AE', zone: 'dwc' },
  { id: 'pl_auh', name: 'Abu Dhabi Airport (AUH)', code: 'AUH', type: 'airport', city: 'Abu Dhabi', country: 'AE', zone: 'auh' },
  { id: 'pl_marina', name: 'Dubai Marina', type: 'area', city: 'Dubai', country: 'AE', zone: 'marina' },
  { id: 'pl_jbr', name: 'JBR, Jumeirah Beach Residence', type: 'area', city: 'Dubai', country: 'AE', zone: 'marina' },
  { id: 'pl_downtown', name: 'Downtown Dubai', type: 'area', city: 'Dubai', country: 'AE', zone: 'central' },
  { id: 'pl_bb', name: 'Business Bay', type: 'area', city: 'Dubai', country: 'AE', zone: 'central' },
  { id: 'pl_deira', name: 'Deira', type: 'area', city: 'Dubai', country: 'AE', zone: 'deira' },
  { id: 'pl_palm', name: 'Palm Jumeirah', type: 'area', city: 'Dubai', country: 'AE', zone: 'palm' },
  { id: 'pl_atlantis', name: 'Atlantis The Palm', type: 'hotel', city: 'Dubai', country: 'AE', zone: 'palm' },
  { id: 'pl_jwm', name: 'JW Marriott Marquis, Business Bay', type: 'hotel', city: 'Dubai', country: 'AE', zone: 'central' },
  { id: 'pl_rove', name: 'Rove Downtown', type: 'hotel', city: 'Dubai', country: 'AE', zone: 'central' },
  { id: 'pl_address_marina', name: 'Address Dubai Marina', type: 'hotel', city: 'Dubai', country: 'AE', zone: 'marina' },
  { id: 'pl_sharjah', name: 'Sharjah city', type: 'area', city: 'Sharjah', country: 'AE', zone: 'shj' },
  { id: 'pl_ad_city', name: 'Abu Dhabi city (Corniche)', type: 'area', city: 'Abu Dhabi', country: 'AE', zone: 'ad' },
  { id: 'pl_yas', name: 'Yas Island', type: 'area', city: 'Abu Dhabi', country: 'AE', zone: 'ad' },
  { id: 'pl_nbo', name: 'Nairobi Airport (NBO) JKIA', code: 'NBO', type: 'airport', city: 'Nairobi', country: 'KE', zone: 'nbo' },
  { id: 'pl_nbo_cbd', name: 'Nairobi CBD', type: 'area', city: 'Nairobi', country: 'KE', zone: 'nairobi' },
  { id: 'pl_westlands', name: 'Westlands, Nairobi', type: 'area', city: 'Nairobi', country: 'KE', zone: 'nairobi' },
  { id: 'pl_mara', name: 'Masai Mara (Talek gate camps)', type: 'area', city: 'Masai Mara', country: 'KE', zone: 'mara' },
  { id: 'pl_diani', name: 'Diani Beach', type: 'area', city: 'Diani', country: 'KE', zone: 'diani' },
];

/** Standard-car price (AED), minutes, km between zones. Other classes are priced from this in the mock. */
export const ZONE_RATES: Record<string, [number, number, number]> = {
  'dxb|marina': [120, 40, 35], 'dxb|central': [95, 20, 15], 'dxb|deira': [75, 15, 8], 'dxb|palm': [140, 40, 38], 'dxb|ad': [350, 90, 140], 'dxb|dwc': [160, 45, 60],
  'dwc|marina': [150, 35, 30], 'dwc|central': [170, 40, 45], 'dwc|palm': [160, 40, 35],
  'auh|ad': [120, 30, 30], 'auh|marina': [380, 80, 120], 'auh|central': [400, 90, 135],
  'central|ad': [350, 90, 135], 'central|deira': [60, 20, 10], 'marina|deira': [110, 40, 35], 'deira|palm': [120, 40, 35],
  'central|shj': [120, 40, 30], 'marina|shj': [170, 55, 55], 'dxb|shj': [90, 25, 20], 'deira|shj': [80, 25, 18], 'marina|ad': [330, 80, 120], 'central|marina': [90, 30, 25], 'central|palm': [100, 30, 25], 'marina|palm': [70, 15, 8],
  'nbo|nairobi': [128, 35, 18], 'nbo|mara': [1060, 330, 270], 'nairobi|mara': [1060, 330, 260]
};

export const VEHICLES = [
  { vehicleClass: 'standard' as const, name: 'Standard', models: 'Toyota Camry, Lexus ES or similar', image: "/images/vehicles/car.svg", pax: 3, bags: 2, factor: 1, inclusions: ['Meet & greet', 'Bottled water', 'Free cancellation 12 h'] },
  { vehicleClass: 'business' as const, name: 'Business', models: 'Mercedes-Benz E-Class or similar', image: "/images/vehicles/car.svg", pax: 3, bags: 2, factor: 2.08, inclusions: ['Chauffeur in suit', 'Wi-Fi', 'Free cancellation 12 h'] },
  { vehicleClass: 'suv' as const, name: 'SUV / minivan', models: 'GMC Yukon, Toyota Previa or similar', image: "/images/vehicles/suv.svg", pax: 6, bags: 5, factor: 1.5, inclusions: ['Meet & greet', 'Child seats on request'] },
  { vehicleClass: 'van' as const, name: 'Group van', models: 'Toyota HiAce or similar', image: "/images/vehicles/van.svg", pax: 12, bags: 10, factor: 2.33, inclusions: ['Meet & greet', 'Space for big luggage'] },
];

export const ROUTE_SLUGS: { slug: string; mode: 'airport' | 'local' | 'intercity' | 'hourly'; from: string; to: string; hours?: number }[] = [
  { slug: 'dubai-airport-to-dubai-marina', mode: 'airport', from: 'pl_dxb_t3', to: 'pl_marina' },
  { slug: 'dubai-airport-to-downtown-dubai', mode: 'airport', from: 'pl_dxb_t3', to: 'pl_downtown' },
  { slug: 'dubai-airport-to-palm-jumeirah', mode: 'airport', from: 'pl_dxb_t3', to: 'pl_palm' },
  { slug: 'abu-dhabi-airport-to-abu-dhabi-city', mode: 'airport', from: 'pl_auh', to: 'pl_ad_city' },
  { slug: 'dwc-airport-to-dubai-marina', mode: 'airport', from: 'pl_dwc', to: 'pl_marina' },
  { slug: 'nairobi-airport-to-nairobi-cbd', mode: 'airport', from: 'pl_nbo', to: 'pl_nbo_cbd' },
  { slug: 'downtown-dubai-to-dubai-marina', mode: 'local', from: 'pl_downtown', to: 'pl_marina' },
  { slug: 'dubai-to-abu-dhabi', mode: 'intercity', from: 'pl_downtown', to: 'pl_ad_city' },
  { slug: 'dubai-to-sharjah', mode: 'intercity', from: 'pl_downtown', to: 'pl_sharjah' },
  { slug: 'nairobi-to-masai-mara', mode: 'intercity', from: 'pl_nbo_cbd', to: 'pl_mara' },
  { slug: 'dubai-half-day-car-with-driver', mode: 'hourly', from: 'pl_downtown', to: 'pl_downtown', hours: 5 },
  { slug: 'dubai-full-day-car-with-driver', mode: 'hourly', from: 'pl_downtown', to: 'pl_downtown', hours: 10 },
];

// ---------- Packages ----------

const STD_POLICIES = [
  'Hotels are confirmed by our team within 24 hours of payment. If a hotel is not available we offer a similar one or a full refund.',
  'Free cancellation up to 15 days before arrival. 50% charge from 14 to 7 days, no refund within 7 days.',
  'Prices are per person sharing a double room, taxes included.',
];

export const PACKAGES: PackageDetail[] = [
  {
    id: 'pkg_dubai_classic', slug: 'dubai-classic-4-nights', title: 'Dubai Classic: City, Desert and the Marina', image: `${IMG}/burjarab.jpg`, country: 'AE',
    nights: 4, days: 5, cities: [{ name: 'Dubai', nights: 4 }], includes: ['4★ hotel', 'Airport transfers', '3 tours', 'Breakfast'],
    fromPrice: aed(1890), wasPrice: aed(2150), badge: 'Best seller', rating: 4.8, reviews: 342,
    gallery: [`${IMG}/burjarab.jpg`, `${IMG}/desert.jpg`, `${IMG}/dhow.jpg`, `${IMG}/burj-view.jpg`],
    overview: 'The Dubai first-timers want: Burj Khalifa at sunset, an evening in the dunes, dinner on the Marina and a free day for the beach or the malls.',
    highlights: [{ title: 'Burj Khalifa', text: 'Level 124 at sunset' }, { title: 'Desert safari', text: 'BBQ dinner and shows' }, { title: 'Dhow cruise', text: 'Marina by night' }, { title: 'Transfers', text: 'Private, both ways' }],
    itinerary: [
      { day: 1, title: 'Arrive in Dubai', text: 'Private pickup at DXB and check in. Evening at leisure.', image: `${IMG}/hero-transfer.jpg`, tags: ['Airport pickup', 'Hotel'] },
      { day: 2, title: 'City tour and Burj Khalifa', text: 'Half-day city tour, then Level 124 at sunset.', image: `${IMG}/burj-top.jpg`, tags: ['City tour', 'Burj Khalifa'] },
      { day: 3, title: 'Evening desert safari', text: 'Dune bashing, camel ride and BBQ dinner with shows.', image: `${IMG}/desert.jpg`, tags: ['Desert safari', 'Dinner'] },
      { day: 4, title: 'Free day and dhow cruise', text: 'Beach or shopping, then dinner cruise at the Marina.', image: `${IMG}/dhow.jpg`, tags: ['Dhow cruise', 'Dinner'] },
      { day: 5, title: 'Departure', text: 'Check out and private drop to DXB.', tags: ['Airport drop'] },
    ],
    hotels: [{ name: 'Rove Downtown or similar', city: 'Dubai', stars: 4, nights: 4, meals: 'Breakfast', image: `${IMG}/burj-night.jpg` }],
    inclusions: ['4 nights with breakfast', 'Private airport transfers', 'Burj Khalifa Level 124', 'Desert safari with dinner', 'Dhow cruise dinner', 'Half-day city tour'],
    exclusions: ['Flights', 'UAE visa', 'Tourism Dirham fee (paid at the hotel)', 'Lunches'],
    policies: STD_POLICIES, validFrom: '2026-11-01', validTill: '2027-04-30', minPax: 2, faqs: [],
  },
  {
    id: 'pkg_mara', slug: 'masai-mara-safari-nairobi', title: 'Masai Mara Safari with Nairobi Stay', image: `${IMG}/mara-zebra.jpg`, country: 'KE',
    nights: 3, days: 4, cities: [{ name: 'Nairobi', nights: 1 }, { name: 'Masai Mara', nights: 2 }], includes: ['Tented lodge', '4x4 jeep', '4 game drives', 'Full board'],
    fromPrice: aed(3270), wasPrice: aed(3640), badge: 'Kenya', rating: 4.9, reviews: 204,
    gallery: [`${IMG}/mara-lion.jpg`, `${IMG}/mara-zebra.jpg`, `${IMG}/mara-jeep.jpg`],
    overview: 'Four days built around the Mara: a night in Nairobi, two nights in a tented lodge inside the reserve and four game drives with a private driver-guide.',
    highlights: [{ title: '4 game drives', text: 'Big Five territory' }, { title: 'Tented lodge', text: 'Inside the reserve' }, { title: 'Full board', text: 'In the Mara' }, { title: 'JKIA transfers', text: 'Both ways' }],
    itinerary: [
      { day: 1, title: 'Arrive in Nairobi', text: 'Private pickup at JKIA, check in to your hotel.', image: `${IMG}/city-nairobi.jpg`, tags: ['Airport pickup', 'Hotel'] },
      { day: 2, title: 'Drive to the Masai Mara', text: 'Through the Great Rift Valley viewpoint; afternoon game drive.', image: `${IMG}/mara-jeep.jpg`, tags: ['5 h 30 drive', 'Game drive', 'Full board'] },
      { day: 3, title: 'Full day in the Mara', text: 'Morning and afternoon drives, picnic lunch by the Mara River.', image: `${IMG}/mara-zebra.jpg`, tags: ['2 game drives', 'Optional balloon'] },
      { day: 4, title: 'Sunrise drive, return to Nairobi', text: 'Early drive, breakfast, back to Nairobi or on to Diani.', image: `${IMG}/mara-lion.jpg`, tags: ['Airport drop'] },
    ],
    hotels: [
      { name: 'Nairobi Serena or similar', city: 'Nairobi', stars: 4, nights: 1, meals: 'Breakfast', image: `${IMG}/city-nairobi.jpg` },
      { name: 'Mara Sopa Lodge or similar', city: 'Masai Mara', nights: 2, meals: 'Full board', image: `${IMG}/mara-jeep.jpg` },
    ],
    inclusions: ['3 nights accommodation', 'Private 4x4 with pop-up roof', '4 game drives', 'Park fees', 'Full board in the Mara', 'JKIA transfers'],
    exclusions: ['Flights', 'Kenya eTA', 'Balloon safari', 'Tips'],
    policies: STD_POLICIES, validFrom: '2027-01-01', validTill: '2027-12-31', minPax: 2, faqs: [{ q: 'When is the migration?', a: 'River crossings usually happen from July to October.' }],
  },
  {
    id: 'pkg_dxb_auh', slug: 'dubai-abu-dhabi-ferrari-world', title: 'Dubai and Abu Dhabi with Ferrari World', image: `${IMG}/qasr.jpg`, country: 'AE',
    nights: 5, days: 6, cities: [{ name: 'Dubai', nights: 3 }, { name: 'Abu Dhabi', nights: 2 }], includes: ['4★ hotels', 'Private transfers', '5 tours'],
    fromPrice: aed(2720), rating: 4.7, reviews: 128,
    gallery: [`${IMG}/qasr.jpg`, `${IMG}/mosque.jpg`, `${IMG}/ferrari.jpg`, `${IMG}/burj-top.jpg`],
    overview: 'Two emirates in six days: Dubai’s icons, then Abu Dhabi’s Grand Mosque, Qasr Al Watan and a day at Ferrari World.',
    highlights: [{ title: 'Grand Mosque', text: 'Guided visit' }, { title: 'Ferrari World', text: 'Full-day pass' }, { title: 'Burj Khalifa', text: 'Level 124' }, { title: 'Desert safari', text: 'With dinner' }],
    itinerary: [
      { day: 1, title: 'Arrive in Dubai', text: 'Private pickup and check in.', tags: ['Airport pickup'] },
      { day: 2, title: 'Dubai city and Burj Khalifa', text: 'City tour and Level 124.', image: `${IMG}/burj-top.jpg`, tags: ['City tour'] },
      { day: 3, title: 'Desert safari', text: 'Afternoon dunes and BBQ dinner.', image: `${IMG}/desert.jpg`, tags: ['Desert safari'] },
      { day: 4, title: 'To Abu Dhabi', text: 'Private transfer, Grand Mosque and Qasr Al Watan.', image: `${IMG}/mosque.jpg`, tags: ['Transfer', 'City tour'] },
      { day: 5, title: 'Ferrari World', text: 'Full day on Yas Island.', image: `${IMG}/ferrari.jpg`, tags: ['Theme park'] },
      { day: 6, title: 'Departure', text: 'Drop to AUH or DXB.', tags: ['Airport drop'] },
    ],
    hotels: [{ name: 'Rove Downtown or similar', city: 'Dubai', stars: 4, nights: 3, meals: 'Breakfast' }, { name: 'Yas Island Rotana or similar', city: 'Abu Dhabi', stars: 4, nights: 2, meals: 'Breakfast' }],
    inclusions: ['5 nights with breakfast', 'All transfers', '5 tours and tickets'], exclusions: ['Flights', 'UAE visa', 'Tourism fees'],
    policies: STD_POLICIES, minPax: 2, faqs: [],
  },
  {
    id: 'pkg_mara_diani', slug: 'masai-mara-and-diani-beach', title: 'Masai Mara and Diani Beach', image: `${IMG}/diani.jpg`, country: 'KE',
    nights: 6, days: 7, cities: [{ name: 'Masai Mara', nights: 2 }, { name: 'Diani', nights: 4 }], includes: ['Lodge + beach resort', 'Domestic flight', '3 game drives'],
    fromPrice: aed(4990), rating: 4.9, reviews: 57,
    gallery: [`${IMG}/diani.jpg`, `${IMG}/mara-lion.jpg`, `${IMG}/mara-zebra.jpg`],
    overview: 'Bush and beach: two nights on safari in the Mara, then a short flight to the white sand of Diani for four days by the Indian Ocean.',
    highlights: [{ title: 'Safari', text: '3 game drives' }, { title: 'Beach', text: '4 nights in Diani' }, { title: 'Flight', text: 'Mara to Ukunda' }, { title: 'Meals', text: 'Half board' }],
    itinerary: [
      { day: 1, title: 'Nairobi to the Mara', text: 'Pickup at JKIA, drive to the Mara.', tags: ['Transfer'] },
      { day: 2, title: 'Full day in the Mara', text: 'Two game drives.', image: `${IMG}/mara-lion.jpg`, tags: ['Game drives'] },
      { day: 3, title: 'Fly to Diani', text: 'Morning drive, then flight to Ukunda.', image: `${IMG}/diani.jpg`, tags: ['Flight'] },
      { day: 4, title: 'Beach days', text: 'At leisure in Diani.', tags: ['Beach'] },
      { day: 7, title: 'Departure', text: 'Drop to Ukunda or Mombasa airport.', tags: ['Airport drop'] },
    ],
    hotels: [{ name: 'Mara Sopa Lodge or similar', city: 'Masai Mara', nights: 2, meals: 'Full board' }, { name: 'Southern Palms or similar', city: 'Diani', stars: 4, nights: 4, meals: 'Half board' }],
    inclusions: ['6 nights', 'Mara–Ukunda flight', '3 game drives', 'Park fees'], exclusions: ['International flights', 'Kenya eTA'],
    policies: STD_POLICIES, minPax: 2, faqs: [],
  },
];

export const COUPONS: Record<string, { pct: number; min: number }> = { OLA10: { pct: 10, min: 200 } };
