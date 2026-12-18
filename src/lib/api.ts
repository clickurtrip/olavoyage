// Typed client for the site's own /api (Cloudflare Worker). The browser never calls Bubble.
import type {
  ActivityCard, ActivityDetail, ActivityQuote, Booking, CartItem, CartPrice, Category, Destination, GuestDetails, PackageCard,
  PackageDetail, PackageQuote, PartnerMe, PickupLocations, Place, PlaceMatch, PlaceSuggestion, Rates, TransferResult, TransferRoute, TransferSearch, User,
} from '@shared/types';
import { getAttribution } from './attribution';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call<T>(endpoint: string, body?: object, method: 'GET' | 'POST' = body ? 'POST' : 'GET'): Promise<T> {
  let url = `/api/${endpoint}`;
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (method === 'GET' && body) {
    const qs = new URLSearchParams(Object.entries(body).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]));
    if (qs.toString()) url += `?${qs}`;
  } else if (body) {
    init.headers = { 'content-type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Something went wrong. Please try again.', res.status, data.code);
  return data as T;
}

export type GoogleReview = { author: string; authorUrl?: string; photo?: string; rating: number; text: string; when: string; at: string };
export type GoogleReviews = { name: string; rating: number; count: number; mapsUrl: string; writeUrl: string; reviews: GoogleReview[] } | null;

export type ProductReview = { id: string; name: string; country?: string; rating: number; title?: string; text: string; travelDate: string; at: string; product?: string; reply?: string };
export type ReviewSummary = { rating: number; count: number; items: ProductReview[] };
export type ReviewableItem = { bookingId: string; itemId: string; kind: string; title: string; image?: string; date: string; url: string };

export const api = {
  googleReviews: () => call<GoogleReviews>('google_reviews'),
  reviews: (kind: string, url: string) => call<ReviewSummary>('reviews', { kind, url }, 'GET'),
  reviewsPending: () => call<ReviewableItem[]>('reviews_pending', {}),
  reviewSubmit: (p: { itemId: string; rating: number; title?: string; text: string }) => call<{ ok: boolean }>('review_submit', p),
  destinations: () => call<Destination[]>('destinations'),
  categories: () => call<Category[]>('categories'),
  activities: (p: { city?: string; category?: string; country?: string } = {}) => call<ActivityCard[]>('activities', p, 'GET'),
  activity: (slug: string) => call<ActivityDetail>('activity', { slug }, 'GET'),
  activityQuote: (p: { activityId: string; optionId: string; transferId: string; areaId?: string; date: string; adults: number; children: number; infants: number }) =>
    call<ActivityQuote>('activity_quote', p),
  places: () => call<Place[]>('transfer_places'),
  routes: () => call<TransferRoute[]>('transfer_routes'),
  transferSearch: (s: TransferSearch) => call<TransferResult>('transfer_search', s),
  packages: (country?: string) => call<PackageCard[]>('packages', { country }, 'GET'),
  package: (slug: string) => call<PackageDetail>('package', { slug }, 'GET'),
  packageQuote: (p: { packageId: string; date: string; rooms: number; adults: number; childrenWithBed: number; childrenNoBed: number; infants: number; removed?: string[]; added?: string[] }) =>
    call<PackageQuote>('package_quote', p),
  packageRequest: (p: { packageId: string; date: string; rooms: number; adults: number; childrenWithBed: number; childrenNoBed: number; infants: number; mobile: string; note: string; removed?: string[]; added?: string[] }) =>
    call<{ ref: string }>('package_request', { ...p, attribution: getAttribution() }),
  rates: () => call<Rates>('rates'),
  pickupLocations: () => call<PickupLocations>('pickup_locations'),
  placeSearch: (q: string, areaId: string | undefined, session: string) => call<PlaceSuggestion[]>('place_search', { q, areaId, session }),
  placeResolve: (placeId: string, session: string) => call<PlaceMatch>('place_resolve', { placeId, session }),
  cartPrice: (items: CartItem[], coupon?: string) => call<CartPrice>('cart_price', { items, coupon }),
  otpSend: (email: string) => call<{ sent: boolean; hint?: string }>('otp_send', { email }),
  otpVerify: (email: string, code: string, name?: string) => call<{ user: User }>('otp_verify', { email, code, name }),
  waStart: (mobile: string) => call<{ link: string; code: string; expiresIn: number }>('wa_start', { mobile }),
  waPoll: () => call<{ state?: 'none' | 'waiting' | 'expired' | 'need_email'; user?: User }>('wa_poll', {}),
  waFinish: (email: string, code: string, name: string) => call<{ user: User }>('wa_finish', { email, code, name }),
  logout: () => call<{ ok: boolean }>('logout', {}),
  me: () => call<User>('me'),
  createBooking: (items: CartItem[], guest: GuestDetails, coupon?: string, via?: 'link' | 'code') =>
    call<{ booking: Booking }>('booking_create', { items, guest, coupon, via, attribution: getAttribution() }),
  partnerResolve: (link: string) => call<{ code: string; name: string }>('partner_resolve', { link }),
  partnerMe: () => call<PartnerMe>('partner_me', {}),
  partnerShare: (share: number) => call<{ ok: boolean; share: number }>('partner_share', { share }),
  paymentLink: (bookingId: string) => call<{ url?: string; paid?: boolean }>('payment_link_create', { bookingId }),
  verifyPayment: (bookingId: string) => call<{ paid: boolean; status: Booking['status']; booking?: Booking }>('payment_verify', { bookingId }),
  bookings: () => call<Booking[]>('bookings_list'),
  booking: (id: string) => call<Booking>('booking_detail', { id }, 'GET'),
  cancelBooking: (id: string, itemId?: string) => call<{ cancelled: boolean; requested?: boolean; message?: string }>('booking_cancel', { id, itemId }),
};
