export const ATHENS_CENTER = { lat: 37.9795, lng: 23.7337 };

export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Rank partners for a request: closer, with more free capacity and better rating wins.
 * matchScore = 0.5·proximity + 0.35·capacity headroom + 0.15·rating
 * proximity  = e^(−distance / 6 km)
 */
export function rankPartners(partners, origin, { maxKm = 40 } = {}) {
  const o = origin && origin.lat != null ? origin : ATHENS_CENTER;
  const ranked = partners
    .map((p) => {
      const distance = haversineKm(o, p);
      const load = p.load ?? 0;
      const headroom = p.capacity > 0 ? Math.max(0, 1 - load / p.capacity) : 0;
      const proximity = Math.exp(-distance / 6);
      const ratingN = Math.max(0, Math.min(1, ((p.rating ?? 4) - 3) / 2));
      const matchScore = Math.round((0.5 * proximity + 0.35 * headroom + 0.15 * ratingN) * 100) / 100;
      return { ...p, distance_km: Math.round(distance * 10) / 10, headroom, matchScore };
    })
    .filter((p) => p.headroom > 0);
  // Only nearby partners compete; if none within reach, offer the closest few (courier pickup territory).
  const near = ranked.filter((p) => p.distance_km <= maxKm);
  if (near.length) return near.sort((a, b) => b.matchScore - a.matchScore);
  return ranked.sort((a, b) => a.distance_km - b.distance_km).slice(0, 2).map((p) => ({ ...p, far: true }));
}
