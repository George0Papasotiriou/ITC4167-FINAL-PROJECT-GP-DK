/**
 * Places across Greece (city-centre coordinates from OpenStreetMap place nodes, rounded).
 * Athens is split into neighbourhoods; everywhere else is one city entry.
 * `tier` drives how many demo partners each place gets (3 = metro, 2 = regional, 1 = town).
 */
export const PLACES = [
  // Athens neighbourhoods
  { name: 'Pangrati', city: 'Athens', region: 'Attica', lat: 37.9680, lng: 23.7470, tier: 0 },
  { name: 'Kolonaki', city: 'Athens', region: 'Attica', lat: 37.9780, lng: 23.7440, tier: 0 },
  { name: 'Exarchia', city: 'Athens', region: 'Attica', lat: 37.9870, lng: 23.7330, tier: 0 },
  { name: 'Koukaki', city: 'Athens', region: 'Attica', lat: 37.9650, lng: 23.7250, tier: 0 },
  { name: 'Kypseli', city: 'Athens', region: 'Attica', lat: 38.0000, lng: 23.7400, tier: 0 },
  { name: 'Plaka', city: 'Athens', region: 'Attica', lat: 37.9720, lng: 23.7300, tier: 0 },
  { name: 'Ampelokipoi', city: 'Athens', region: 'Attica', lat: 37.9880, lng: 23.7600, tier: 0 },
  { name: 'Neos Kosmos', city: 'Athens', region: 'Attica', lat: 37.9580, lng: 23.7300, tier: 0 },
  { name: 'Gazi', city: 'Athens', region: 'Attica', lat: 37.9780, lng: 23.7120, tier: 0 },
  { name: 'Psyrri', city: 'Athens', region: 'Attica', lat: 37.9790, lng: 23.7240, tier: 0 },
  { name: 'Kallithea', city: 'Kallithea', region: 'Attica', lat: 37.9550, lng: 23.7020, tier: 1 },
  { name: 'Zografou', city: 'Zografou', region: 'Attica', lat: 37.9750, lng: 23.7700, tier: 1 },
  // Greater Attica
  { name: 'Piraeus', city: 'Piraeus', region: 'Attica', lat: 37.9420, lng: 23.6465, tier: 2 },
  { name: 'Kifisia', city: 'Kifisia', region: 'Attica', lat: 38.0736, lng: 23.8114, tier: 1 },
  { name: 'Marousi', city: 'Marousi', region: 'Attica', lat: 38.0500, lng: 23.8000, tier: 1 },
  { name: 'Glyfada', city: 'Glyfada', region: 'Attica', lat: 37.8650, lng: 23.7530, tier: 2 },
  { name: 'Peristeri', city: 'Peristeri', region: 'Attica', lat: 38.0150, lng: 23.6915, tier: 1 },
  { name: 'Agia Paraskevi', city: 'Agia Paraskevi', region: 'Attica', lat: 38.0050, lng: 23.8200, tier: 1 },
  // Mainland & islands
  { name: 'Thessaloniki', city: 'Thessaloniki', region: 'Central Macedonia', lat: 40.6401, lng: 22.9444, tier: 3 },
  { name: 'Patras', city: 'Patras', region: 'Western Greece', lat: 38.2466, lng: 21.7346, tier: 3 },
  { name: 'Heraklion', city: 'Heraklion', region: 'Crete', lat: 35.3387, lng: 25.1442, tier: 3 },
  { name: 'Larissa', city: 'Larissa', region: 'Thessaly', lat: 39.6390, lng: 22.4191, tier: 2 },
  { name: 'Volos', city: 'Volos', region: 'Thessaly', lat: 39.3622, lng: 22.9422, tier: 2 },
  { name: 'Ioannina', city: 'Ioannina', region: 'Epirus', lat: 39.6650, lng: 20.8537, tier: 2 },
  { name: 'Chania', city: 'Chania', region: 'Crete', lat: 35.5138, lng: 24.0180, tier: 2 },
  { name: 'Rhodes', city: 'Rhodes', region: 'South Aegean', lat: 36.4349, lng: 28.2176, tier: 2 },
  { name: 'Kalamata', city: 'Kalamata', region: 'Peloponnese', lat: 37.0389, lng: 22.1142, tier: 2 },
  { name: 'Kavala', city: 'Kavala', region: 'Eastern Macedonia & Thrace', lat: 40.9376, lng: 24.4129, tier: 2 },
  { name: 'Alexandroupoli', city: 'Alexandroupoli', region: 'Eastern Macedonia & Thrace', lat: 40.8457, lng: 25.8739, tier: 2 },
  { name: 'Corfu', city: 'Corfu', region: 'Ionian Islands', lat: 39.6243, lng: 19.9217, tier: 2 },
  { name: 'Lamia', city: 'Lamia', region: 'Central Greece', lat: 38.8997, lng: 22.4341, tier: 1 },
  { name: 'Tripoli', city: 'Tripoli', region: 'Peloponnese', lat: 37.5097, lng: 22.3729, tier: 1 },
  { name: 'Chalkida', city: 'Chalkida', region: 'Central Greece', lat: 38.4636, lng: 23.5953, tier: 1 },
  { name: 'Serres', city: 'Serres', region: 'Central Macedonia', lat: 41.0856, lng: 23.5475, tier: 1 },
  { name: 'Drama', city: 'Drama', region: 'Eastern Macedonia & Thrace', lat: 41.1500, lng: 24.1474, tier: 1 },
  { name: 'Kozani', city: 'Kozani', region: 'Western Macedonia', lat: 40.3007, lng: 21.7887, tier: 1 },
  { name: 'Rethymno', city: 'Rethymno', region: 'Crete', lat: 35.3644, lng: 24.4822, tier: 1 },
  { name: 'Katerini', city: 'Katerini', region: 'Central Macedonia', lat: 40.2719, lng: 22.5025, tier: 1 },
  { name: 'Trikala', city: 'Trikala', region: 'Thessaly', lat: 39.5557, lng: 21.7679, tier: 1 },
  { name: 'Xanthi', city: 'Xanthi', region: 'Eastern Macedonia & Thrace', lat: 41.1349, lng: 24.8880, tier: 1 },
  { name: 'Komotini', city: 'Komotini', region: 'Eastern Macedonia & Thrace', lat: 41.1224, lng: 25.4066, tier: 1 },
  { name: 'Agrinio', city: 'Agrinio', region: 'Western Greece', lat: 38.6218, lng: 21.4077, tier: 1 },
  { name: 'Mytilene', city: 'Mytilene', region: 'North Aegean', lat: 39.1046, lng: 26.5550, tier: 1 },
  { name: 'Ermoupoli', city: 'Ermoupoli', region: 'South Aegean', lat: 37.4448, lng: 24.9425, tier: 1 },
  { name: 'Nafplio', city: 'Nafplio', region: 'Peloponnese', lat: 37.5673, lng: 22.8016, tier: 1 },
  { name: 'Sparta', city: 'Sparta', region: 'Peloponnese', lat: 37.0730, lng: 22.4297, tier: 1 },
  { name: 'Chios', city: 'Chios', region: 'North Aegean', lat: 38.3710, lng: 26.1358, tier: 1 },
  { name: 'Veria', city: 'Veria', region: 'Central Macedonia', lat: 40.5243, lng: 22.2022, tier: 1 },
  { name: 'Karditsa', city: 'Karditsa', region: 'Thessaly', lat: 39.3640, lng: 21.9214, tier: 1 },
  { name: 'Preveza', city: 'Preveza', region: 'Epirus', lat: 38.9592, lng: 20.7517, tier: 1 },
  { name: 'Arta', city: 'Arta', region: 'Epirus', lat: 39.1606, lng: 20.9858, tier: 1 },
  { name: 'Corinth', city: 'Corinth', region: 'Peloponnese', lat: 37.9395, lng: 22.9320, tier: 1 },
  { name: 'Pyrgos', city: 'Pyrgos', region: 'Western Greece', lat: 37.6754, lng: 21.4410, tier: 1 },
  { name: 'Edessa', city: 'Edessa', region: 'Central Macedonia', lat: 40.8016, lng: 22.0478, tier: 1 },
  { name: 'Kastoria', city: 'Kastoria', region: 'Western Macedonia', lat: 40.5190, lng: 21.2685, tier: 1 },
  { name: 'Zakynthos', city: 'Zakynthos', region: 'Ionian Islands', lat: 37.7870, lng: 20.8979, tier: 1 },
  { name: 'Kos', city: 'Kos', region: 'South Aegean', lat: 36.8935, lng: 27.2889, tier: 1 },
  { name: 'Naxos', city: 'Naxos', region: 'South Aegean', lat: 37.1036, lng: 25.3766, tier: 1 },
  { name: 'Fira (Santorini)', city: 'Santorini', region: 'South Aegean', lat: 36.4167, lng: 25.4317, tier: 1 },
];

/**
 * Pilot scope: the app launches in ONE municipality (the Municipality of Athens) before it grows.
 * Only these neighbourhoods can register, get matched and earn points; everywhere else in the list
 * is the expansion roadmap and joins a waitlist.
 */
export const PILOT = { name: 'Municipality of Athens', city: 'Athens', center: { lat: 37.9755, lng: 23.7348 }, radiusKm: 6 };
export const PILOT_PLACES = PLACES.filter((p) => p.city === PILOT.city);
export const EXPANSION = PLACES.filter((p) => p.city !== PILOT.city);
export const inPilot = (place) => !!place && place.city === PILOT.city;

export const placeByName = (name) => PLACES.find((p) => p.name === name);

export function nearestPlace(lat, lng, list = PLACES) {
  let best = list[0];
  let bd = Infinity;
  for (const p of list) {
    const d = (p.lat - lat) ** 2 + ((p.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export const placeLabel = (p) => (p.city === 'Athens' ? `Athens · ${p.name}` : p.name);
