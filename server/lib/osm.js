/**
 * Live open data: OpenStreetMap recycling points via the Overpass API, loaded per
 * map area. Greece is split into 0.2° cells (~20 km); each cell is fetched once and
 * cached for 6 hours so we stay a polite consumer of a free public service.
 */
// Public Overpass instances, tried in order (the main one is often overloaded).
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const CELL = 0.2;
const TTL = 6 * 60 * 60 * 1000;
const cache = new Map(); // key -> { at, data }
const inflight = new Map();
let lastError = null;

export function osmStatus() {
  const total = [...cache.values()].reduce((a, c) => a + c.data.length, 0);
  return { cached: cache.size > 0, count: total, cells: cache.size, error: lastError };
}

const cellOf = (lat, lng) => [Math.floor(lat / CELL) * CELL, Math.floor(lng / CELL) * CELL];

export async function recyclingPoints(lat = 37.98, lng = 23.73) {
  const [s, w] = cellOf(lat, lng);
  const key = `${s.toFixed(1)},${w.toFixed(1)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  if (inflight.has(key)) return inflight.get(key);
  const bbox = `${s.toFixed(3)},${w.toFixed(3)},${(s + CELL).toFixed(3)},${(w + CELL).toFixed(3)}`;
  const query = `[out:json][timeout:20];(node["amenity"="recycling"](${bbox});way["amenity"="recycling"](${bbox}););out center 500;`;
  const job = (async () => {
    let body = null;
    let err = null;
    for (const url of MIRRORS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          body: 'data=' + encodeURIComponent(query),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'RecyclingHub-student-prototype/1.0' },
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`Overpass HTTP ${res.status} (${new URL(url).host})`);
        body = await res.json();
        break;
      } catch (e) { err = e; }
    }
    if (!body) { lastError = err?.message || 'Overpass unavailable'; if (hit) return hit.data; throw err || new Error(lastError); }
    lastError = null;
    const data = body.elements
      .map((e) => {
        const la = e.lat ?? e.center?.lat;
        const lo = e.lon ?? e.center?.lon;
        if (la == null) return null;
        const tags = e.tags || {};
        const materials = Object.keys(tags).filter((k) => k.startsWith('recycling:') && tags[k] === 'yes').map((k) => k.slice(10));
        return { id: `${e.type}/${e.id}`, lat: la, lng: lo, name: tags.name || tags.operator || 'Recycling point', kind: tags.recycling_type || 'container', materials };
      })
      .filter(Boolean);
    cache.set(key, { at: Date.now(), data });
    return data;
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}
