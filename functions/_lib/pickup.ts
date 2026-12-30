// Pickup hotels and addresses for activities with a transfer.
// 1. ClickUrTrip's own saved places (Bubble "Location": hotels, malls, attractions, each tied to a pickup area).
//    Sent to the browser once (cached), so typing is instant and costs no Bubble calls.
// 2. If the guest's hotel isn't there: Google Maps (Places API, key kept on the server). The chosen pin is matched to
//    the nearest pickup area using ClickUrTrip's saved places around it, so a Deira price can't get a Downtown hotel.
import type { PickupLocations, PickupPlace, PlaceMatch, PlaceSuggestion } from '../../shared/types';
import { callBubble } from './bubble';
import { cached } from './cache';
import type { Env } from './env';
import { snapshot, SNAPSHOT_AGE } from './snapshot';


type RawLocation = { id: string; name: string; type: string; areaId: string; areaName: string; lat: number; lng: number };

const rawLocations = (env: Env) =>
  cached('bubble_pickup_locations', { v: 2 }, () => snapshot(env, 'ov_pickup_locations:v1', SNAPSHOT_AGE.reviews, async () => {
    const r = await callBubble<{ locations?: RawLocation[] }>(env, 'ov_pickup_locations', {});
    return (r?.locations ?? []).filter((l) => l?.id && l.name && l.areaId && (l.lat || l.lng));
  }));

const googleOn = (env: Env) => !!env.GOOGLE_MAPS_API_KEY;

export async function livePickupLocations(env: Env): Promise<PickupLocations> {
  const raw = await rawLocations(env);
  const areas: Record<string, string> = {};
  const places: PickupPlace[] = raw.map((l) => {
    areas[l.areaId] = l.areaName;
    return { id: l.id, name: l.name.trim(), type: l.type || 'Other', areaId: l.areaId, lat: l.lat, lng: l.lng };
  });
  places.sort((a, b) => a.name.localeCompare(b.name));
  return { places, areas, google: googleOn(env) };
}

// ---------- Matching a map pin to a pickup area ----------

const toRad = (d: number) => (d * Math.PI) / 180;
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** The pickup area of a point: vote of the 5 nearest saved places (closer ones count more). Null if nothing within 6 km. */
export function nearestArea(places: PickupPlace[], at: { lat: number; lng: number }): string | null {
  const near = places
    .map((p) => ({ p, d: km(at, p) }))
    .filter((x) => x.d <= 6)
    .sort((x, y) => x.d - y.d)
    .slice(0, 5);
  if (!near.length) return null;
  const votes = new Map<string, number>();
  for (const { p, d } of near) votes.set(p.areaId, (votes.get(p.areaId) ?? 0) + 1 / Math.max(d, 0.15));
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Middle of an area, from its saved places (to steer Google's suggestions towards it). */
function areaCentre(places: PickupPlace[], areaId: string) {
  const ps = places.filter((p) => p.areaId === areaId);
  if (!ps.length) return null;
  return { lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lng: ps.reduce((s, p) => s + p.lng, 0) / ps.length };
}

// ---------- Google Maps (Places API, new) ----------

const PLACES = 'https://places.googleapis.com/v1';

async function google<T>(env: Env, path: string, init: RequestInit & { fields?: string }): Promise<T> {
  const r = await fetch(`${PLACES}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY ?? '',
      ...(init.fields ? { 'X-Goog-FieldMask': init.fields } : {}),
    },
  });
  if (!r.ok) {
    console.error('google places', r.status, (await r.text()).slice(0, 300));
    throw new Error('Google Maps search is not available right now.');
  }
  return (await r.json()) as T;
}

type GAuto = { suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[] };

export async function placeSearch(env: Env, p: { q: string; areaId?: string; session: string }): Promise<PlaceSuggestion[]> {
  const q = p.q.trim().slice(0, 80);
  if (!googleOn(env) || q.length < 3) return [];
  const { places } = await livePickupLocations(env);
  const centre = (p.areaId && areaCentre(places, p.areaId)) || { lat: 25.2048, lng: 55.2708 };
  const r = await google<GAuto>(env, '/places:autocomplete', {
    method: 'POST',
    body: JSON.stringify({
      input: q,
      sessionToken: p.session.slice(0, 64),
      includedRegionCodes: ['ae'],
      languageCode: 'en',
      locationBias: { circle: { center: { latitude: centre.lat, longitude: centre.lng }, radius: 15000 } },
    }),
  });
  return (r.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((x): x is NonNullable<typeof x> => !!x?.placeId)
    .slice(0, 6)
    .map((x) => ({ placeId: x.placeId, name: x.structuredFormat?.mainText?.text ?? x.text?.text ?? '', address: x.structuredFormat?.secondaryText?.text ?? '' }));
}

type GPlace = { id: string; displayName?: { text: string }; formattedAddress?: string; location?: { latitude: number; longitude: number } };

export async function placeResolve(env: Env, p: { placeId: string; session: string }): Promise<PlaceMatch | null> {
  if (!googleOn(env) || !/^[\w-]{10,300}$/.test(p.placeId)) return null;
  const g = await google<GPlace>(env, `/places/${encodeURIComponent(p.placeId)}?sessionToken=${encodeURIComponent(p.session.slice(0, 64))}&languageCode=en`, {
    method: 'GET',
    fields: 'id,displayName,formattedAddress,location',
  });
  if (!g.location) return null;
  const at = { lat: g.location.latitude, lng: g.location.longitude };
  const { places, areas } = await livePickupLocations(env);
  const areaId = nearestArea(places, at);
  return { placeId: g.id, name: g.displayName?.text ?? '', address: g.formattedAddress ?? '', lat: at.lat, lng: at.lng, areaId, areaName: areaId ? areas[areaId] ?? '' : '' };
}

/**
 * Server check before a booking: each activity pickup must be a picked place (ours or Google) in the item's area.
 * Returns a message for the guest, or null when everything matches.
 */
export function checkPickups(
  data: PickupLocations,
  items: { key: string; kind: string; areaId?: string; areaName?: string; transferId?: string }[],
  guest: Record<string, { pickupId?: string; pickupLat?: number; pickupLng?: number; pickupPlaceId?: string } | undefined>,
): string | null {
  const norm = (s = '') => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const same = (a: string | null | undefined, b?: string, bName?: string) => !!a && !!b && (a === b || (!!bName && norm(data.areas[a]) === norm(bName)));
  for (const i of items) {
    if (i.kind !== 'activity' || !i.areaId || i.transferId === 'direct') continue;
    const g = guest[i.key] ?? {};
    let areaId: string | null = null;
    if (g.pickupId) areaId = data.places.find((p) => p.id === g.pickupId)?.areaId ?? null;
    else if (g.pickupPlaceId && Number.isFinite(g.pickupLat) && Number.isFinite(g.pickupLng)) areaId = nearestArea(data.places, { lat: g.pickupLat!, lng: g.pickupLng! });
    else return `Please choose your pickup hotel in ${i.areaName ?? 'your area'} from the list.`;
    if (!same(areaId, i.areaId, i.areaName))
      return `Your pickup hotel isn't in ${i.areaName ?? 'the pickup area you chose'}. Please choose a hotel there, or switch the pickup area.`;
  }
  return null;
}
