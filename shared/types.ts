// Data shapes shared by the website (src/) and the server layer (functions/).
// Bubble (ClickUrTrip app, Ola Voyage office) is the only database; these are the shapes the
// ov_* backend workflows return (see docs/bubble-endpoints.md).

/** Amounts are already rounded: AED/USD/EUR/GBP to 2 decimals, INR/KES to 0. */
export type Money = { amount: number; currency: string };

export type CountryCode = 'AE' | 'KE';

export type Destination = {
  /** Page address: /things-to-do/<slug> */
  slug: string;
  name: string;
  country: CountryCode;
  countryName: string;
  heroImage: string;
  tagline?: string;
  activityCount: number;
  fromPrice?: Money;
};

export type Category = { slug: string; name: string };

/** How the guest gets to the activity: on their own, shared pickup (SIC) or a private car (PVT). */
export type GetThere = 'direct' | 'sic' | 'pvt';

/** "From" prices per way of getting there (only the ways this activity offers). */
export type ModePrices = {
  /** Ticket only, per adult. */
  direct?: Money;
  /** Ticket + shared pickup, per adult. */
  sic?: Money;
  /** Ticket + private car, per adult when 2 adults share one car. */
  pvt?: Money;
  /** Cheapest private car on its own. */
  pvtCar?: Money;
};

export type PickupArea = { id: string; name: string };

/** One card in a listing. */
export type ActivityCard = {
  id: string;
  slug: string;
  citySlug: string;
  cityName: string;
  country: CountryCode;
  name: string;
  image: string;
  category: string;
  categorySlug: string;
  /** "6 h", "Full day" */
  duration: string;
  rating?: number;
  reviews?: number;
  fromPrice: Money;
  /** Shown crossed out when an offer applies. */
  wasPrice?: Money;
  instant: boolean;
  freeCancellation: boolean;
  hotelPickup: boolean;
  /** Short label on the photo: "Likely to sell out", "New". */
  badge?: string;
  popular?: boolean;
  /** Ways of getting there with their "from" prices. */
  modes?: ModePrices;
};

/** How the guest gets there: ticket only, shared transfer or private car (ClickUrTrip "Transfer Type"). */
export type TransferChoice = {
  id: string;
  label: string;
  /** Extra on top of the ticket price; 0 when included. */
  extra: Money;
  /** 'person' = per traveller, 'vehicle' = per car (private). */
  per: 'person' | 'vehicle';
  /** Guests per car, for private transfers. */
  seats?: number;
};

/** Shared pickup price for one pickup area (per person, AED, VAT included). */
export type SicPrice = { adult: number; child: number; minPax?: number; maxPax?: number };
/** A private car that can do this trip from one pickup area (per car, AED, VAT included). */
export type CarPrice = { unit: number; seats: number; name: string };

/** An option of an activity (ClickUrTrip "Activity Options"), e.g. "Level 124 & 125 · Prime hours". */
export type ActivityOption = {
  id: string;
  name: string;
  description?: string;
  features: string[];
  adult: Money;
  child: Money;
  /** Infants are free unless set. */
  infant?: Money;
  wasAdult?: Money;
  transfers: TransferChoice[];
  /** True when guests pick a time slot. */
  timed: boolean;
  /** Priced per vehicle (private tours): `adult` is the price per car of `seats` guests. */
  perVehicle?: boolean;
  seats?: number;
  /** Ways of getting there this option offers. */
  modes?: GetThere[];
  /** Transfer prices by pickup area id, so the page can show totals instantly (the server re-checks every quote). */
  sicByArea?: Record<string, SicPrice>;
  pvtByArea?: Record<string, CarPrice[]>;
  /** Fewest guests per booking for this option's ticket. */
  minPax?: number;
};

export type Faq = { q: string; a: string };

export type ActivityDetail = ActivityCard & {
  gallery: string[];
  description: string;
  highlights: string[];
  inclusions: string[];
  exclusions: string[];
  knowBefore: string[];
  cancellation: string;
  address?: string;
  languages?: string;
  /** "15:00 to 21:00" */
  timing?: string;
  options: ActivityOption[];
  /** Age rules from the Activity record. */
  ages: { childFrom: number; childTo: number; infantTo: number; childAllowed: boolean; infantAllowed: boolean };
  /** 0 = Sunday … 6 = Saturday. */
  closedWeekdays: number[];
  minPax: number;
  maxPax?: number;
  faqs: Faq[];
  related: ActivityCard[];
  /** Pickup areas offered for shared and private transfers. */
  pickupAreas?: PickupArea[];
  /** Pickup area chosen at first (Bur Dubai, else Deira). */
  defaultAreaId?: string;
};

export type Pax = { adults: number; children: number; infants: number };

export type Slot = { time: string; left?: number; soldOut?: boolean };

export type PriceLine = { label: string; amount: number };

/** Live price and free slots for one option on one date. */
export type ActivityQuote = {
  activityId: string;
  optionId: string;
  transferId: string;
  date: string;
  available: boolean;
  /** Why it can't be booked ("Closed on Mondays"). */
  note?: string;
  slots: Slot[];
  currency: string;
  lines: PriceLine[];
  total: number;
  wasTotal?: number;
  /** Latest free cancellation (ISO), for the first slot when the option is timed. */
  freeCancelUntil?: string;
  /** Hours before the start that free cancellation ends (e.g. 24), so the site can show it for the chosen time. */
  freeCancelHours?: number;
  /** Where the tour happens: times are shown in its local time (Dubai or Kenya). */
  country?: CountryCode;
  /** The car chosen for a private transfer, e.g. "7 Seater Van". */
  vehicle?: string;
  /** Pickup times the guest chooses from (shared: set by staff; private: the possible window). */
  pickupTimes?: string[];
  /** Shared transfer return times the guest chooses from. */
  returnTimes?: string[];
  /** Opening hours on that date (local clock), when ClickUrTrip has them. */
  hours?: { open: string; close: string };
};

// ---------- Transfers ----------

export type PlaceType = 'airport' | 'hotel' | 'area' | 'landmark';

export type Place = {
  id: string;
  name: string;
  type: PlaceType;
  /** Short code for airports: DXB, AUH, NBO. */
  code?: string;
  city: string;
  country: CountryCode;
};

/**
 * The four kinds of transfer sold (ClickUrTrip Transfer Type / Service Type):
 * airport (to or from an airport), local (within a city), intercity, hourly (car with driver, half or full day).
 */
export type TransferMode = 'airport' | 'local' | 'intercity' | 'hourly';

export type TransferSearch = {
  mode: TransferMode;
  from: string;
  /** Not used for hourly. */
  to: string;
  date: string;
  time: string;
  pax: number;
  /** Large suitcases. */
  bags: number;
  /** Cabin bags and backpacks. */
  handBags?: number;
  childSeats?: number;
  /** Hourly only: 5 (half day) or 10 (full day). */
  hours?: number;
  /** Return trip (not for hourly). */
  returnDate?: string;
  returnTime?: string;
};

export type VehicleClass = 'standard' | 'business' | 'suv' | 'van' | 'bus';

export type VehicleOption = {
  /** ClickUrTrip Transfer Rate id. */
  id: string;
  vehicleClass: VehicleClass;
  name: string;
  models: string;
  image: string;
  pax: number;
  bags: number;
  inclusions: string[];
  /** Total for the search: both ways when a return is asked for, child seats included. */
  price: Money;
  bestValue?: boolean;
};

export type TransferResult = {
  mode: TransferMode;
  from: Place;
  /** Same as `from` for hourly. */
  to: Place;
  hours?: number;
  /** Price includes the return trip. */
  withReturn: boolean;
  /** Child seats priced in. */
  childSeats: number;
  distanceKm?: number;
  durationMin?: number;
  waitingMin: number;
  freeCancelHours: number;
  options: VehicleOption[];
};

/** A popular route with its own SEO page: /transfers/<slug>. */
export type TransferRoute = {
  slug: string;
  mode: TransferMode;
  /** Hourly pages: 5 or 10. */
  hours?: number;
  from: Place;
  to: Place;
  durationMin: number;
  distanceKm?: number;
  fromPrice: Money;
};

// ---------- Packages ----------

export type PackageCard = {
  id: string;
  slug: string;
  title: string;
  image: string;
  country: CountryCode;
  nights: number;
  days: number;
  cities: { name: string; nights: number }[];
  includes: string[];
  fromPrice: Money;
  wasPrice?: Money;
  badge?: string;
  rating?: number;
  reviews?: number;
};

export type ItineraryDay = { day: number; title: string; text: string; image?: string; tags: string[] };
export type PackageHotel = { name: string; city: string; stars?: number; nights: number; meals: string; image?: string };

export type PackageDetail = PackageCard & {
  gallery: string[];
  overview: string;
  highlights: { title: string; text: string }[];
  itinerary: ItineraryDay[];
  hotels: PackageHotel[];
  inclusions: string[];
  exclusions: string[];
  policies: string[];
  validFrom?: string;
  validTill?: string;
  minPax: number;
  faqs: Faq[];
  /** Live ClickUrTrip packages: guests send a booking request, staff confirm the price and send a payment link. */
  requestOnly?: boolean;
};

export type Rooms = { rooms: number; adults: number; childrenWithBed: number; childrenNoBed: number; infants: number };

export type PackageQuote = {
  packageId: string;
  date: string;
  available: boolean;
  note?: string;
  currency: string;
  lines: PriceLine[];
  total: number;
  wasTotal?: number;
  /** Live packages: transfers, tours and extras the guest can remove (included) or add (optional). */
  options?: PackageOption[];
  /** Some part has no live rate: the guest sends a request and our team confirms the price. */
  onRequest?: boolean;
  missing?: string[];
};

export type PackageOption = { id: string; kind: 'transfer' | 'activity' | 'extra'; title: string; optional: boolean; chosen: boolean };

// ---------- Cart, checkout, bookings ----------

export type CartKind = 'activity' | 'transfer' | 'package';

/** What the browser keeps in its cart. Prices are never trusted: the server re-prices everything. */
export type CartItem = {
  key: string;
  kind: CartKind;
  /** Activity id, Transfer Rate id or Tour Package id. */
  refId: string;
  title: string;
  image: string;
  url: string;
  date: string;
  /** Activity: the time slot (entry time), when the option has slots. */
  time?: string;
  /** Activity with a transfer: chosen pickup time (and return time for shared transfers, in returnTime). */
  pickupTime?: string;
  /** Activity: option + transfer choice. */
  optionId?: string;
  optionName?: string;
  /** Way of getting there: direct / sic / pvt. */
  transferId?: string;
  transferName?: string;
  /** Pickup area for shared or private transfers. */
  areaId?: string;
  areaName?: string;
  pax: Pax;
  /** Transfer: places and luggage. */
  fromId?: string;
  toId?: string;
  fromName?: string;
  toName?: string;
  bags?: number;
  mode?: TransferMode;
  hours?: number;
  handBags?: number;
  childSeats?: number;
  returnDate?: string;
  returnTime?: string;
  /** Package: rooms, and the services the guest removed (included) or added (optional). */
  rooms?: Rooms;
  removed?: string[];
  added?: string[];
  /** Price when added, shown until the server re-prices it. */
  shownPrice: Money;
};

export type PricedItem = {
  key: string;
  price?: Money;
  /** Why it can't be booked any more (sold out, date passed). */
  error?: string;
  /** What we need from the guest at checkout. */
  needs: ('flight' | 'pickup' | 'dropoff')[];
};

export type CartPrice = {
  currency: string;
  items: PricedItem[];
  subtotal: number;
  discount: number;
  total: number;
  /** VAT included in the total. */
  vat: number;
  couponApplied?: string;
  couponError?: string;
  /** BnB partner whose code gave the discount. */
  partnerName?: string;
};

export type GuestDetails = {
  firstName: string;
  lastName: string;
  mobile: string;
  country: string;
  requests?: string;
  /** Per cart item key: flight number, pickup address. */
  items: Record<string, ItemGuest>;
};

/** What the guest told us for one cart item. For activity pickups the place is picked from a list, never free text. */
export type ItemGuest = {
  flight?: string;
  pickup?: string;
  dropoff?: string;
  /** ClickUrTrip saved place (Location) id, when picked from our list. */
  pickupId?: string;
  /** Google Maps place, when the hotel wasn't in our list. */
  pickupPlaceId?: string;
  pickupAddress?: string;
  pickupLat?: number;
  pickupLng?: number;
  /** Pickup area the place belongs to (must match the cart item's area). */
  pickupAreaId?: string;
};

// ---------- Pickup places ----------

/** A ClickUrTrip saved place (hotel, mall, attraction…) and its pickup area. */
export type PickupPlace = { id: string; name: string; type: string; areaId: string; lat: number; lng: number };
export type PickupLocations = { places: PickupPlace[]; areas: Record<string, string>; google: boolean };
export type PlaceSuggestion = { placeId: string; name: string; address: string };
/** A Google place matched to ClickUrTrip's nearest pickup area (null when it's too far from any). */
export type PlaceMatch = { placeId: string; name: string; address: string; lat: number; lng: number; areaId: string | null; areaName: string };

export type BookingStatus = 'pending_payment' | 'confirmed' | 'on_request' | 'completed' | 'cancelled';
export type ItemStatus = 'confirmed' | 'on_request' | 'cancelled' | 'completed';

export type Voucher = {
  ref: string;
  pickupTime?: string;
  pickupPlace?: string;
  meetingPoint?: string;
  driverName?: string;
  driverPhone?: string;
  vehicle?: string;
  notes?: string;
};

export type BookingItem = {
  id: string;
  kind: CartKind;
  title: string;
  image?: string;
  date: string;
  time?: string;
  summary: string;
  status: ItemStatus;
  price: Money;
  voucher?: Voucher;
  /** Free cancellation until this time (ISO), when it applies. */
  freeCancelUntil?: string;
  /** Where the service happens: times are shown in its local time. */
  country?: CountryCode;
  /** Product page (for reviews). */
  url?: string;
};

export type Booking = {
  /** What the guest sees, e.g. OV-2612004 (the ClickUrTrip file number). */
  id: string;
  createdAt: string;
  status: BookingStatus;
  firstDate: string;
  lastDate: string;
  items: BookingItem[];
  total: Money;
  paid: boolean;
  /** Unpaid bookings expire at this time. */
  expiresAt?: string;
  lead: { name: string; email: string; mobile?: string };
  payment?: { id: string; method: string; amount: number; currency: string; paidAt: string };
  invoiceNo?: string;
  /** Partner discount already taken off the total. */
  discount?: Money;
  partner?: { code: string; name: string };
};

export type User = { id: string; name: string; email: string; mobile?: string; country?: string; emailVerified: boolean };

/** Display currencies. Prices are charged in the booking's own currency. */
export type Rates = { base: string; rates: Record<string, number>; updated: string };

// ---------- BnB partners ----------
export type PartnerSaleStatus = 'awaiting_payment' | 'upcoming' | 'earned' | 'paid_out' | 'cancelled';
export type PartnerSaleView = {
  bookingId: string; guest: string; items: string; via: string; firstDate: string; lastDate: string;
  total: number; discount: number; commission: number; createdAt: string; payoutAt?: string; payoutRef?: string; status: PartnerSaleStatus;
  partnerId?: string; partnerName?: string; code?: string;
};
export type PartnerTotals = { upcoming: number; earned: number; paidOut: number; bookings: number };
export type PartnerMe = {
  partner: { name: string; code: string; url: string; share: number } | null;
  sales?: PartnerSaleView[];
  totals?: PartnerTotals;
};
