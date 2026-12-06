/**
 * Seeds a realistic Athens ecosystem on first boot: partners (fictional, clearly
 * marked as demo), citizens, ~8 weeks of request history, marketplace listings,
 * rewards and the demo accounts used in presentations.
 */
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { tx } from './db.js';
import { CATEGORIES, RECYCLABLES, co2For, handoverCode, pointsFor, recyclingPoints } from './lib/catalog.js';
import { recommend } from './lib/engine.js';
import { hydratePartner } from './lib/services.js';
import { rankPartners } from './lib/geo.js';
import { PILOT_PLACES, placeByName } from '../shared/places.js';
import { PARTNER_PHOTOS, photoFor } from '../shared/photos.js';

// Pilot scope: the whole demo ecosystem lives in the Municipality of Athens.
export const DISTRICTS = PILOT_PLACES;
/** Bump when the demo data model changes: an older database is wiped and re-seeded on boot. */
export const SEED_VERSION = 'athens-pilot-2';
const TABLES = ['redemptions', 'rewards', 'notifications', 'points_ledger', 'request_events', 'requests', 'listings', 'items', 'audit_log', 'waitlist', 'users', 'partners'];

const ALL_RECYCLABLE = Object.keys(CATEGORIES);

const PARTNERS = [
  { name: 'Athens Central Recycling Centre', type: 'recycling_center', district: 'Gazi', lat: 37.9785, lng: 23.7115, accepts: ALL_RECYCLABLE, capacity: 60, rating: 4.7, hours: 'Mon–Sat 08:00–20:00', description: 'Full-service material recovery facility: plastics, glass, metals, paper, WEEE and batteries.' },
  { name: 'Kypseli Eco-Point', type: 'recycling_center', district: 'Kypseli', lat: 38.0010, lng: 23.7390, accepts: ['plastic', 'glass', 'metal', 'paper', 'batteries', 'clothing'], capacity: 30, rating: 4.4, hours: 'Mon–Fri 09:00–18:00', description: 'Neighbourhood drop-off point for household recyclables and textiles.' },
  { name: 'Neos Kosmos Material Hub', type: 'recycling_center', district: 'Neos Kosmos', lat: 37.9585, lng: 23.7310, accepts: ['metal', 'plastic', 'glass', 'paper', 'batteries', 'electronics', 'appliances', 'furniture', 'bikes_sports'], capacity: 40, rating: 4.5, hours: 'Mon–Sat 07:30–19:00', description: 'Bulky waste and e-waste specialists with certified WEEE treatment partners.' },
  { name: 'ReFix Repair Café', type: 'repair_shop', district: 'Exarchia', lat: 37.9862, lng: 23.7338, accepts: ['electronics', 'appliances', 'toys', 'bikes_sports', 'clothing', 'furniture'], capacity: 25, rating: 4.9, hours: 'Tue–Sun 11:00–21:00', description: 'Community repair café: volunteers and pros fix small electronics, appliances and more.' },
  { name: 'Volt Electronics Repair', type: 'repair_shop', district: 'Ampelokipoi', lat: 37.9878, lng: 23.7585, accepts: ['electronics', 'appliances'], capacity: 12, rating: 4.6, hours: 'Mon–Fri 10:00–19:00', description: 'Phone, laptop and appliance repairs with a 6-month warranty.' },
  { name: 'Pedal Bike Workshop', type: 'repair_shop', district: 'Koukaki', lat: 37.9643, lng: 23.7238, accepts: ['bikes_sports'], capacity: 15, rating: 4.8, hours: 'Mon–Sat 09:00–17:00', description: 'Bike tune-ups, wheel truing and second-hand parts.' },
  { name: 'Stitch & Mend Tailors', type: 'repair_shop', district: 'Pangrati', lat: 37.9688, lng: 23.7462, accepts: ['clothing'], capacity: 15, rating: 4.7, hours: 'Mon–Sat 09:30–18:30', description: 'Alterations, zips, patches and shoe repair.' },
  { name: 'Heart of Athens Charity', type: 'charity', district: 'Plaka', lat: 37.9728, lng: 23.7296, accepts: ['clothing', 'toys', 'books_media', 'kitchenware', 'furniture', 'appliances', 'electronics'], capacity: 35, rating: 4.8, hours: 'Mon–Sat 09:00–17:00', description: 'Supports families in need across Attica with household essentials.' },
  { name: "Little Steps Children's Aid", type: 'charity', district: 'Kolonaki', lat: 37.9792, lng: 23.7448, accepts: ['toys', 'clothing', 'books_media'], capacity: 20, rating: 4.9, hours: 'Mon–Fri 10:00–16:00', description: 'Toys, books and clothes for children in shelters and foster care.' },
  { name: 'Second Story Thrift', type: 'second_hand', district: 'Psyrri', lat: 37.9783, lng: 23.7238, accepts: ['furniture', 'clothing', 'books_media', 'kitchenware', 'electronics', 'bikes_sports', 'toys'], capacity: 30, rating: 4.5, hours: 'Daily 10:00–20:00', description: 'Curated second-hand store: buys quality items and accepts donations.' },
  { name: 'Loop Furniture Exchange', type: 'second_hand', district: 'Koukaki', lat: 37.9628, lng: 23.7212, accepts: ['furniture', 'appliances'], capacity: 20, rating: 4.3, hours: 'Mon–Sat 09:00–18:00', description: 'Refurbishes and resells furniture and large appliances.' },
  { name: 'GreenWheels Collections', type: 'courier', district: 'Psyrri', lat: 37.9842, lng: 23.7282, accepts: ALL_RECYCLABLE, capacity: 80, rating: 4.6, hours: 'Daily 08:00–22:00', description: 'Electric-van doorstep collections across central Athens.' },
  { name: 'EcoCargo Bikes', type: 'courier', district: 'Pangrati', lat: 37.9702, lng: 23.7402, accepts: ['clothing', 'books_media', 'toys', 'electronics', 'kitchenware', 'plastic', 'glass', 'metal', 'paper', 'batteries'], capacity: 40, rating: 4.8, hours: 'Mon–Sat 08:00–20:00', description: 'Zero-emission cargo-bike pickups for small items.' },
];

const NAMES = {
  recycling_center: ['{c} Recycling Centre', '{c} Eco-Point', '{c} Green Point', '{c} Material Recovery Hub'],
  repair_shop: ['Repair Café {c}', '{c} Fix-It Lab', '{c} Electronics Clinic', '{c} Bike & Gear Workshop'],
  charity: ['{c} Solidarity Hub', '{c} Community Wardrobe', 'Kids of {c} Aid', '{c} Social Pantry'],
  second_hand: ['{c} Second Life Store', 'Loop Thrift {c}', '{c} Vintage Exchange'],
  courier: ['{c} Green Couriers'],
};
const ACCEPTS = {
  recycling_center: ALL_RECYCLABLE,
  repair_shop: ['electronics', 'appliances', 'bikes_sports', 'toys', 'clothing', 'furniture'],
  charity: ['clothing', 'toys', 'books_media', 'kitchenware', 'furniture', 'appliances'],
  second_hand: ['furniture', 'clothing', 'books_media', 'kitchenware', 'electronics', 'bikes_sports', 'toys'],
  courier: ALL_RECYCLABLE,
};
const HOURS = { recycling_center: 'Mon–Sat 08:00–19:00', repair_shop: 'Tue–Sat 10:00–19:00', charity: 'Mon–Fri 09:00–17:00', second_hand: 'Daily 10:00–20:00', courier: 'Daily 08:00–21:00' };
const DESC = {
  recycling_center: 'Municipal drop-off for plastics, glass, metals, paper, WEEE and batteries.',
  repair_shop: 'Repairs for electronics, appliances, bikes and more, with honest quotes.',
  charity: 'Collects household essentials for families and people in need.',
  second_hand: 'Buys quality second-hand goods and resells them locally.',
  courier: 'Low-emission doorstep collections across the city.',
};
const TIER_TYPES = {
  3: ['recycling_center', 'recycling_center', 'repair_shop', 'repair_shop', 'charity', 'charity', 'second_hand', 'courier'],
  2: ['recycling_center', 'repair_shop', 'charity', 'second_hand', 'courier'],
  1: ['recycling_center', 'charity'],
};

const TITLES = {
  electronics: ['iPhone 11 (cracked screen)', 'Dell laptop', 'Bluetooth speaker', 'Old Android tablet', 'Wireless headphones', 'Gaming mouse', 'Digital camera', 'Router'],
  appliances: ['Electric kettle', 'Microwave oven', 'Toaster', 'Hair dryer', 'Coffee machine', 'Vacuum cleaner', 'Desk fan', 'Blender'],
  furniture: ['Wooden chair', 'IKEA bookshelf', 'Coffee table', 'Office desk', 'Bedside table', 'Two-seater sofa', 'Wardrobe'],
  clothing: ['Winter jacket', 'Denim jeans', 'Running shoes', 'Wool sweater', 'Kids T-shirts (bag)', 'Leather boots', 'Summer dress'],
  books_media: ['Box of novels', 'University textbooks', 'Vinyl records', 'Board game set', 'DVD collection', 'Cookbooks'],
  toys: ['LEGO set', 'Plush toys', 'Wooden puzzle', 'Toy car track', 'Doll house', 'Kids scooter'],
  bikes_sports: ['City bike', 'Mountain bike', 'Yoga mat', 'Dumbbells set', 'Tennis racket', 'Football boots', 'Skateboard'],
  kitchenware: ['Frying pan', 'Set of plates', 'Cooking pot', 'Glass jars', 'Cutlery set', 'Moka pot'],
  plastic: ['PET water bottles', 'Plastic food containers', 'Shampoo bottles', 'Yoghurt pots'],
  glass: ['Wine bottles', 'Glass jars', 'Olive oil bottles'],
  metal: ['Aluminium cans', 'Tin cans', 'Old cooking foil trays'],
  paper: ['Cardboard boxes', 'Old newspapers', 'Delivery packaging'],
  batteries: ['AA batteries', 'Old phone battery', 'Laptop battery'],
};

const FIRST = ['Maria', 'Giorgos', 'Eleni', 'Dimitris', 'Katerina', 'Nikos', 'Sofia', 'Yannis', 'Anna', 'Kostas', 'Despina', 'Petros', 'Ioanna', 'Stavros', 'Christina', 'Andreas', 'Vasiliki', 'Michalis', 'Zoe', 'Thanos', 'Irene', 'Panos', 'Lena', 'Alexis', 'Daphne', 'Leonidas', 'Chloe', 'Manos', 'Rena', 'Fotis'];
const LAST = ['Papadaki', 'Nikolaou', 'Georgiou', 'Dimitriou', 'Ioannou', 'Vlachos', 'Karras', 'Antoniou', 'Pappas', 'Christou', 'Makris', 'Lambrou', 'Stavrou', 'Kyriakou', 'Alexiou'];

const CAT_WEIGHTS = { electronics: 14, appliances: 9, furniture: 7, clothing: 16, books_media: 8, toys: 7, bikes_sports: 5, kitchenware: 6, plastic: 10, glass: 5, metal: 5, paper: 6, batteries: 3 };
const COND_WEIGHTS = { new: 8, good: 35, fair: 30, broken: 20, scrap: 7 };

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedIfEmpty(db) {
  const has = Number(db.prepare('SELECT COUNT(*) c FROM partners').get().c);
  const version = db.prepare("SELECT value FROM meta WHERE key = 'seed_version'").get()?.value;
  if (has > 0 && version === SEED_VERSION) return false;
  if (has > 0) {
    // Demo data from an older model (e.g. the Greece-wide prototype): start the pilot fresh.
    console.log(`[seed] data version ${version || 'none'} → ${SEED_VERSION}: re-seeding the Athens pilot`);
    tx(db, () => { for (const t of TABLES) db.prepare(`DELETE FROM ${t}`).run(); db.prepare("DELETE FROM sqlite_sequence").run(); });
  }
  const rand = rng(20261209);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const weighted = (w) => { const tot = Object.values(w).reduce((a, b) => a + b, 0); let x = rand() * tot; for (const [k, v] of Object.entries(w)) { if ((x -= v) <= 0) return k; } return Object.keys(w)[0]; };
  const fmt = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  const ts = (daysAgo, hour = 12, min = 0) => { const d = new Date(Date.now() - daysAgo * 86400e3); d.setUTCHours(hour, min, Math.floor(rand() * 59), 0); return fmt(Math.min(d.getTime(), Date.now() - (5 + rand() * 120) * 60e3)); };
  const addMin = (s, m) => fmt(Math.min(new Date(s.replace(' ', 'T') + 'Z').getTime() + m * 60e3, Date.now() - 60e3));
  const randomPass = () => bcrypt.hashSync(crypto.randomBytes(12).toString('hex'), 8);

  tx(db, () => {
    /* partners */
    const insP = db.prepare('INSERT INTO partners (name, type, description, district, address, lat, lng, accepts, hours, phone, rating, capacity, is_demo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)');
    PARTNERS.forEach((p, i) => insP.run(p.name, p.type, p.description, p.district, `${10 + i * 7} Demo Street, ${p.district}, Athens`, p.lat, p.lng, JSON.stringify(p.accepts), p.hours, `+30 210 000 ${String(1000 + i * 37).slice(0, 4)}`, p.rating, p.capacity));
    let n = 0;
    for (const place of []) { // pilot: no partners outside the Municipality of Athens yet
      TIER_TYPES[place.tier].forEach((type, k) => {
        const types = place.tier === 1 && k === 1 && n % 2 ? 'repair_shop' : type;
        const names = NAMES[types];
        const name = names[(n + k) % names.length].replace('{c}', place.city);
        const lat = place.lat + (rand() - 0.5) * 0.022;
        const lng = place.lng + (rand() - 0.5) * 0.028;
        const address = `${12 + ((n * 7) % 180)} Odos Anakyklosis, ${place.city}`;
        const phone = `+30 2${String(10 + (n % 89)).padStart(2, '0')} 000 ${String(1000 + n * 13).slice(-4)}`;
        insP.run(name, types, DESC[types], place.name, address, lat, lng, JSON.stringify(ACCEPTS[types]), HOURS[types], phone, Math.round((4.2 + rand() * 0.75) * 10) / 10, 15 + Math.floor(rand() * 40));
        n++;
      });
    }
    // photos, city and region for every partner
    for (const p of db.prepare('SELECT id, name, type, district FROM partners').all()) {
      const list = PARTNER_PHOTOS[p.type];
      const photo = /bike|pedal/i.test(p.name) ? 'photo-1675798227643-da319f8ee8f7' : /stitch|tailor|wardrobe/i.test(p.name) ? 'photo-1466027397211-20d0f2449a3f' : list[p.id % list.length];
      const place = placeByName(p.district) || placeByName('Plaka');
      db.prepare('UPDATE partners SET photo = ?, city = ?, region = ? WHERE id = ?').run(photo, place.city, place.region, p.id);
    }
    const partnerRows = db.prepare('SELECT * FROM partners').all().map((p) => hydratePartner(p, new Map()));
    const pid = (name) => partnerRows.find((p) => p.name === name).id;

    /* users */
    const insU = db.prepare('INSERT INTO users (name, email, password_hash, role, partner_id, district, lat, lng, avatar_hue, consent_analytics, consent_location, is_demo, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const dist = (name) => DISTRICTS.find((d) => d.name === name);
    const jitter = () => (rand() - 0.5) * 0.008;
    const demo = Number(insU.run('Alex Papadopoulos', 'demo@recyclinghub.app', randomPass(), 'citizen', null, 'Pangrati', dist('Pangrati').lat + 0.001, dist('Pangrati').lng - 0.002, 152, 1, 1, 1, ts(70)).lastInsertRowid);
    insU.run('Maria Konstantinou', 'partner@recyclinghub.app', randomPass(), 'partner', pid('Athens Central Recycling Centre'), 'Gazi', null, null, 265, 1, 0, 1, ts(90));
    insU.run('Nikos Georgiou', 'repair@recyclinghub.app', randomPass(), 'partner', pid('ReFix Repair Café'), 'Exarchia', null, null, 210, 1, 0, 1, ts(90));
    insU.run('Eco Operations Desk', 'operator@recyclinghub.app', randomPass(), 'admin', null, 'Plaka', null, null, 30, 1, 0, 1, ts(120));
    // one partner-user per remaining partner so notifications have recipients
    partnerRows.forEach((p) => { if (!['Athens Central Recycling Centre', 'ReFix Repair Café'].includes(p.name)) insU.run(`${p.name} Team`, `team${p.id}@partners.recyclinghub.app`, randomPass(), 'partner', p.id, p.district, null, null, 200, 0, 0, 0, ts(90)); });

    const citizens = [demo];
    for (let i = 0; i < 64; i++) {
      const d = pick(DISTRICTS);
      const name = `${FIRST[i % FIRST.length]} ${pick(LAST)}`;
      citizens.push(Number(insU.run(name, `citizen${i}@example.test`, randomPass(), 'citizen', null, d.name, d.lat + jitter(), d.lng + jitter(), Math.floor(rand() * 360), rand() > 0.3 ? 1 : 0, rand() > 0.4 ? 1 : 0, 0, ts(60 + Math.floor(rand() * 30))).lastInsertRowid));
    }
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?');

    const insI = db.prepare(`INSERT INTO items (user_id, title, category, material, condition, est_weight_kg, est_value_eur, repairable, hazardous, ai_source, ai_confidence, recommendation, chosen_action, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insR = db.prepare('INSERT INTO requests (code, item_id, user_id, partner_id, courier_id, action, mode, slot, status, points_awarded, co2_kg, created_at, updated_at, completed_at, handover_code, materials, expires_at, verified_at, verified_by, verified_kg, verify_method) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const insE = db.prepare('INSERT INTO request_events (request_id, status, note, actor, at) VALUES (?,?,?,?,?)');
    const insL = db.prepare('INSERT INTO points_ledger (user_id, delta, reason, ref, co2_kg, kg_diverted, action, at) VALUES (?,?,?,?,?,?,?,?)');
    const couriers = partnerRows.filter((p) => p.type === 'courier');

    // welcome bonus
    citizens.forEach((u) => insL.run(u, 25, 'Welcome bonus', null, 0, 0, null, ts(65)));

    const loads = new Map();
    function makeItem(userId, daysAgo, opts = {}) {
      const category = opts.category || weighted(CAT_WEIGHTS);
      const cat = CATEGORIES[category];
      const condition = opts.condition || (['plastic', 'glass', 'metal', 'paper', 'batteries'].includes(category) ? 'scrap' : weighted(COND_WEIGHTS));
      const kg = Math.round(cat.weight * (0.6 + rand() * 0.8) * 100) / 100;
      const value = condition === 'scrap' ? 0 : Math.round(cat.value * ({ new: 1.2, good: 0.9, fair: 0.5, broken: 0.2 }[condition] || 0) * (0.6 + rand() * 0.8));
      const title = opts.title || (RECYCLABLES.includes(category) ? `Recycling: ${cat.label}` : pick(TITLES[category]));
      const created = ts(daysAgo, 8 + Math.floor(rand() * 12), Math.floor(rand() * 59));
      const item = { title, category, condition, est_weight_kg: kg, est_value_eur: value, repairable: cat.repairability >= 0.5, hazardous: cat.hazardous };
      const u = userRow.get(userId);
      const live = partnerRows.map((p) => ({ ...p, load: loads.get(p.id) || 0 }));
      const rec = recommend(item, { partners: live, origin: u });
      const source = RECYCLABLES.includes(category) ? 'manual' : rand() > 0.35 ? 'mobilenet' : rand() > 0.5 ? 'claude' : 'manual';
      return { ...item, userId, created, rec, source };
    }

    function makeRequest(it, { action, partnerId, status, mode, fast = false }) {
      const iid = Number(insI.run(it.userId, it.title, it.category, null, it.condition, it.est_weight_kg, it.est_value_eur, it.repairable ? 1 : 0, it.hazardous ? 1 : 0, it.source, it.source === 'manual' ? null : Math.round((0.55 + rand() * 0.42) * 100) / 100, JSON.stringify(it.rec), action, status === 'completed' ? 'completed' : ['rejected', 'cancelled'].includes(status) ? 'draft' : 'in_progress', it.created).lastInsertRowid);
      // Everyday recyclables travel on a drop-off pass and are weighed at the centre.
      const recyclable = RECYCLABLES.includes(it.category);
      if (recyclable) { mode = 'dropoff'; it.est_weight_kg = Math.round((0.6 + rand() * 3.4) * 10) / 10; }
      const rp = recyclable ? recyclingPoints({ [it.category]: it.est_weight_kg }) : null;
      const points = rp ? rp.points : pointsFor(it.category, action, it.est_weight_kg);
      const co2 = rp ? rp.co2 : co2For(it.category, action, it.est_weight_kg);
      const near = mode === 'pickup' ? rankPartners(couriers, userRow.get(it.userId)) : [];
      const courier = near[0] && !near[0].far ? near[0].id : null;
      if (mode === 'pickup' && !courier) mode = 'dropoff'; // no courier covers this area
      if (mode === 'dropoff' && status === 'in_transit') status = 'scheduled'; // drop-offs have no courier step
      const created = addMin(it.created, 3 + Math.floor(rand() * 20));
      const doneAfter = 60 * (4 + Math.floor(rand() * 70));
      const completed = status === 'completed' ? addMin(created, fast ? 1 : doneAfter) : null;
      const updated = completed || addMin(created, status === 'requested' ? 0 : 90);
      const code = `RH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const pname = partnerRows.find((p) => p.id === partnerId).name;
      const cname = courier ? partnerRows.find((p) => p.id === courier).name : null;
      const weighed = recyclable || action === 'recycle';
      const method = recyclable || (weighed && mode === 'dropoff') ? 'qr_weighed' : mode === 'pickup' ? 'qr_pickup' : 'qr_dropoff';
      const collected = mode === 'pickup' && ['in_transit', 'completed'].includes(status);
      const verifiedAt = completed ? (collected ? addMin(created, 90) : completed) : collected ? addMin(created, 90) : null;
      const expires = mode === 'dropoff' ? fmt(new Date(created.replace(' ', 'T') + 'Z').getTime() + 14 * 864e5) : null; // not clamped to now
      const rid = Number(insR.run(code, iid, it.userId, partnerId, courier, action, mode, mode === 'pickup' ? 'Tomorrow 10:00–12:00' : null, status, status === 'completed' ? points : recyclable ? 0 : points, status === 'completed' || !recyclable ? co2 : 0, created, updated, completed,
        handoverCode(crypto.randomBytes), recyclable ? JSON.stringify([it.category]) : null, expires, verifiedAt, verifiedAt ? (collected ? cname : pname) : null, completed ? it.est_weight_kg : null, verifiedAt ? (collected ? 'qr_pickup' : method) : null).lastInsertRowid);
      if (recyclable) db.prepare('UPDATE items SET est_weight_kg = ? WHERE id = ?').run(status === 'completed' ? it.est_weight_kg : 0, iid);
      insE.run(rid, 'requested', recyclable ? 'Recycling drop-off pass issued' : mode === 'pickup' ? 'Pickup requested' : 'Drop-off requested', 'citizen', created);
      const verifyNote = recyclable ? `Weighed: ${CATEGORIES[it.category].label.toLowerCase()} ${it.est_weight_kg} kg` : weighed ? `Verified (QR weighed, ${it.est_weight_kg} kg)` : `Verified (${mode === 'pickup' ? 'QR pickup' : 'QR dropoff'}, ${it.est_weight_kg} kg)`;
      const chain = { requested: [], accepted: ['accepted'], scheduled: ['accepted', 'scheduled'], in_transit: ['accepted', 'scheduled', 'in_transit'], completed: mode === 'pickup' ? ['accepted', 'scheduled', 'in_transit', 'completed'] : ['accepted', 'completed'], rejected: ['rejected'], cancelled: ['cancelled'] }[status];
      chain.forEach((s, k) => insE.run(rid, s, s === 'rejected' ? 'Category temporarily not accepted' : s === 'completed' ? verifyNote : s === 'in_transit' ? 'Collected: QR pass scanned at the door' : null, s === 'cancelled' ? 'citizen' : s === 'in_transit' && cname ? cname : pname, addMin(created, s === 'completed' ? (completed ? (new Date(completed.replace(' ', 'T') + 'Z') - new Date(created.replace(' ', 'T') + 'Z')) / 60e3 : 60) : 30 * (k + 1))));
      if (status === 'completed') insL.run(it.userId, points, recyclable ? `Recycled ${it.est_weight_kg} kg at ${pname}` : `${action[0].toUpperCase() + action.slice(1)}: ${it.title}`, code, co2, it.est_weight_kg, action, completed);
      if (['requested', 'accepted', 'scheduled', 'in_transit'].includes(status)) loads.set(partnerId, (loads.get(partnerId) || 0) + 1);
      return rid;
    }

    /* 8 weeks of ecosystem history with weekly seasonality and growth */
    for (let day = 55; day >= 0; day--) {
      const dow = new Date(Date.now() - day * 86400e3).getUTCDay();
      const lambda = 2.2 + (55 - day) * 0.07 + (dow === 6 || dow === 0 ? 2 : 0);
      const count = Math.max(0, Math.round(lambda + (rand() - 0.5) * 3));
      for (let k = 0; k < count; k++) {
        const it = makeItem(pick(citizens.slice(1)), day);
        const best = it.rec.options.find((o) => o.channel === 'partner' && o.partners.length);
        if (!best) continue;
        const partnerId = best.partners[Math.min(best.partners.length - 1, rand() > 0.75 ? 1 : 0)].id;
        let status;
        if (day > 4) status = rand() < 0.86 ? 'completed' : rand() < 0.5 ? 'rejected' : 'cancelled';
        else if (day > 1) status = pick(['completed', 'completed', 'scheduled', 'accepted', 'in_transit']);
        else status = pick(['requested', 'requested', 'accepted', 'scheduled']);
        makeRequest(it, { action: best.action, partnerId, status, mode: rand() > 0.55 ? 'pickup' : 'dropoff' });
      }
    }

    /* the demo citizen's own story */
    const story = [
      { d: 40, category: 'clothing', condition: 'good', title: 'Wool winter coat', action: 'donate', partner: 'Heart of Athens Charity' },
      { d: 34, category: 'electronics', condition: 'broken', title: 'Bluetooth speaker (no sound)', action: 'repair', partner: 'ReFix Repair Café' },
      { d: 27, category: 'plastic', condition: 'scrap', title: 'Recycling: Plastic packaging', action: 'recycle', partner: 'Athens Central Recycling Centre' },
      { d: 22, category: 'toys', condition: 'good', title: 'LEGO Classic box', action: 'donate', partner: "Little Steps Children's Aid" },
      { d: 18, category: 'paper', condition: 'scrap', title: 'Recycling: Paper & cardboard', action: 'recycle', partner: 'Kypseli Eco-Point' },
      { d: 13, category: 'bikes_sports', condition: 'broken', title: 'City bike with flat tyres', action: 'repair', partner: 'Pedal Bike Workshop' },
      { d: 9, category: 'books_media', condition: 'good', title: 'Box of novels', action: 'donate', partner: 'Heart of Athens Charity' },
      { d: 5, category: 'metal', condition: 'scrap', title: 'Recycling: Metal & cans', action: 'recycle', partner: 'Athens Central Recycling Centre' },
      { d: 2, category: 'batteries', condition: 'scrap', title: 'Recycling: Batteries', action: 'recycle', partner: 'Athens Central Recycling Centre' },
    ];
    for (const s of story) {
      const it = makeItem(demo, s.d, s);
      makeRequest(it, { action: s.action, partnerId: pid(s.partner), status: 'completed', mode: s.d % 2 ? 'pickup' : 'dropoff' });
    }
    const openIt = makeItem(demo, 1, { category: 'appliances', condition: 'broken', title: 'Espresso machine (leaking)' });
    makeRequest(openIt, { action: 'repair', partnerId: pid('ReFix Repair Café'), status: 'accepted', mode: 'pickup' });
    const recIt = makeItem(demo, 0, { category: 'electronics', condition: 'scrap', title: 'Old router & cables' });
    makeRequest(recIt, { action: 'recycle', partnerId: pid('Athens Central Recycling Centre'), status: 'requested', mode: 'dropoff' });
    const passIt = makeItem(demo, 0, { category: 'glass', condition: 'scrap', title: 'Recycling: Glass, Plastic packaging' });
    const passId = makeRequest(passIt, { action: 'recycle', partnerId: pid('Athens Central Recycling Centre'), status: 'requested', mode: 'dropoff' });
    db.prepare('UPDATE requests SET materials = ? WHERE id = ?').run(JSON.stringify(['glass', 'plastic']), passId);

    /* one suspiciously fast completion to demonstrate anomaly detection */
    const fastIt = makeItem(citizens[7], 2, { category: 'furniture', condition: 'good', title: 'Wooden chair' });
    makeRequest(fastIt, { action: 'sell', partnerId: pid('Second Story Thrift'), status: 'completed', mode: 'dropoff', fast: true });

    /* make Volt Electronics visibly near capacity to demonstrate intelligent alerts */
    const voltLoad = loads.get(pid('Volt Electronics Repair')) || 0;
    for (let k = voltLoad; k < 11; k++) {
      const it = makeItem(pick(citizens.slice(1)), k % 3, { category: 'electronics', condition: 'broken' });
      makeRequest(it, { action: 'repair', partnerId: pid('Volt Electronics Repair'), status: pick(['requested', 'accepted', 'scheduled']), mode: 'dropoff' });
    }

    /* marketplace */
    const insListing = db.prepare('INSERT INTO listings (item_id, seller_id, buyer_id, kind, price_eur, description, status, views, created_at) VALUES (?,?,?,?,?,?,?,?,?)');
    const listingSeeds = [
      ['furniture', 'good', 'Mid-century armchair', 'sale', 45, 'Solid teak frame, fabric in great shape. Pick-up in Koukaki.'],
      ['electronics', 'good', 'Kindle Paperwhite', 'sale', 40, 'Works perfectly, includes cover and cable.'],
      ['bikes_sports', 'good', 'Road bike (54 cm)', 'sale', 120, 'Serviced last month. Perfect for commuting.'],
      ['clothing', 'new', 'Hiking boots, size 42', 'sale', 35, 'Worn twice, too small for me.'],
      ['kitchenware', 'good', 'Cast-iron skillet', 'sale', 18, 'Seasoned, ready to cook.'],
      ['toys', 'good', 'Wooden train set', 'free', 0, 'My kids outgrew it. Free to a good home!'],
      ['books_media', 'good', 'Python & data science books', 'free', 0, 'Five university textbooks, some notes in margins.'],
      ['furniture', 'fair', 'Kids desk + chair', 'swap', 0, 'Would swap for a bookshelf.'],
      ['appliances', 'good', 'Nespresso machine', 'sale', 30, 'Descaled, works great.'],
      ['electronics', 'fair', 'Mechanical keyboard', 'sale', 25, 'Brown switches, one keycap missing.'],
      ['clothing', 'good', 'Vintage denim jacket', 'sale', 22, 'Size M, 90s style.'],
      ['bikes_sports', 'good', 'Yoga mat + blocks', 'free', 0, 'Clean and in good condition.'],
      ['furniture', 'good', 'Floor lamp', 'sale', 15, 'Warm light, brass finish.'],
      ['glass', 'good', 'Glass storage jars (x12)', 'free', 0, 'Great for pantry storage or crafts.'],
    ];
    listingSeeds.forEach(([category, condition, title, kind, price, desc], k) => {
      const seller = citizens[1 + ((k * 7) % (citizens.length - 1))];
      const it = makeItem(seller, 1 + (k % 9), { category, condition, title });
      const iid = Number(insI.run(seller, title, category, null, condition, it.est_weight_kg, price || it.est_value_eur, 1, 0, it.source, 0.8, JSON.stringify(it.rec), kind === 'sale' ? 'sell' : 'reuse', 'listed', it.created).lastInsertRowid);
      insListing.run(iid, seller, null, kind, price, desc, 'active', Math.floor(rand() * 60), it.created);
    });
    // demo citizen's own listings: one active, one reserved by a buyer (to demo hand-over)
    const own1 = makeItem(demo, 3, { category: 'furniture', condition: 'good', title: 'IKEA Billy bookshelf' });
    const o1 = Number(insI.run(demo, own1.title, 'furniture', 'Particle board', 'good', 14, 25, 1, 0, 'claude', 0.93, JSON.stringify(own1.rec), 'sell', 'listed', own1.created).lastInsertRowid);
    insListing.run(o1, demo, null, 'sale', 25, 'White, 80×202 cm. Easy to disassemble.', 'active', 23, own1.created);
    const own2 = makeItem(demo, 2, { category: 'electronics', condition: 'good', title: 'Sony noise-cancelling headphones' });
    const o2 = Number(insI.run(demo, own2.title, 'electronics', 'Plastic, metal', 'good', 0.3, 60, 1, 0, 'claude', 0.88, JSON.stringify(own2.rec), 'sell', 'listed', own2.created).lastInsertRowid);
    insListing.run(o2, demo, citizens[5], 'sale', 60, 'WH-1000XM3, original case included.', 'reserved', 41, own2.created);
    db.prepare("UPDATE listings SET payment_ref = 'PAY-DEMO-7A21F0', handover_code = ? WHERE item_id = ?").run(handoverCode(crypto.randomBytes), o2);
    // ...and a listing the demo citizen reserved, so they can show their own hand-over code
    const bought = makeItem(citizens[9], 2, { category: 'kitchenware', condition: 'good', title: 'Moka pot (6 cups)' });
    const b1 = Number(insI.run(citizens[9], bought.title, 'kitchenware', 'Aluminium', 'good', 0.6, 12, 1, 0, 'mobilenet', 0.82, JSON.stringify(bought.rec), 'sell', 'listed', bought.created).lastInsertRowid);
    insListing.run(b1, citizens[9], demo, 'sale', 12, 'Bialetti, works perfectly. Pick-up in Pangrati.', 'reserved', 17, bought.created);
    db.prepare("UPDATE listings SET payment_ref = 'PAY-DEMO-3C90B2', handover_code = ? WHERE item_id = ?").run(handoverCode(crypto.randomBytes), b1);

    // a draft waiting for a decision
    const draft = makeItem(demo, 0, { category: 'clothing', condition: 'fair', title: 'Running shoes' });
    insI.run(demo, draft.title, 'clothing', 'Mesh, rubber', 'fair', 0.8, 10, 1, 0, 'mobilenet', 0.71, JSON.stringify(draft.rec), null, 'draft', draft.created);

    /* rewards */
    const insRw = db.prepare('INSERT INTO rewards (partner_id, title, description, cost, icon, stock) VALUES (?,?,?,?,?,?)');
    insRw.run(pid('ReFix Repair Café'), '15% off your next repair', 'Valid on any repair at ReFix Repair Café.', 150, 'Wrench', 50);
    insRw.run(pid('Second Story Thrift'), '€5 thrift voucher', 'Spend it on anything in store.', 200, 'ShoppingBag', 40);
    insRw.run(pid('EcoCargo Bikes'), 'Free cargo-bike pickup', 'One free doorstep collection.', 250, 'Truck', 60);
    insRw.run(null, 'Plant a tree in Attica', 'We plant a native tree in a reforestation project on your behalf.', 400, 'TreePine', 500);
    insRw.run(pid('Pedal Bike Workshop'), 'Free bike tune-up', 'Brakes, gears and tyre check.', 500, 'Bike', 20);
    insRw.run(null, 'Reusable coffee cup', 'Branded RecyclingHub bamboo cup.', 120, 'Coffee', 80);

    /* notifications for the demo user */
    const insN = db.prepare('INSERT INTO notifications (user_id, kind, title, body, link, read, at) VALUES (?,?,?,?,?,?,?)');
    insN.run(demo, 'success', 'Completed: item has a second life!', 'Verified by Athens Central Recycling Centre: batteries weighed and safely recycled.', '/requests', 1, ts(2, 15));
    insN.run(demo, 'request', 'Sony noise-cancelling headphones was reserved', 'Panos paid €60 (held in escrow). At the hand-over, ask for their 6-character code to confirm it.', '/marketplace?mine=1', 0, ts(1, 18));
    insN.run(demo, 'info', 'Request accepted', 'ReFix Repair Café accepted your espresso machine. Courier pickup tomorrow.', '/requests', 0, ts(0, 9));

    /* audit trail */
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('seed_version', ?)").run(SEED_VERSION);
    const insA = db.prepare('INSERT INTO audit_log (actor_id, actor_label, action, entity, entity_id, ip, at) VALUES (?,?,?,?,?,?,?)');
    insA.run(null, 'system', 'system.seed', 'database', null, null, ts(0, 0));
    const setPhoto = db.prepare('UPDATE items SET photo = ? WHERE id = ?');
    for (const it of db.prepare('SELECT id, title, category FROM items WHERE image IS NULL').all()) setPhoto.run(photoFor(it.title, it.category, it.id), it.id);
    const setCity = db.prepare('UPDATE users SET city = ? WHERE id = ?');
    for (const u of db.prepare('SELECT id, district FROM users').all()) setCity.run(placeByName(u.district)?.city || 'Athens', u.id);
  });
  return true;
}

/**
 * Optional typed sign-in for the demo accounts. When DEMO_PASSWORD is set, every
 * demo account (citizen, both partners, courier, operator) gets that password on
 * boot, so presenters can sign in with email + password as well as the one-click
 * buttons. Unset, the demo accounts keep random passwords and are one-click only.
 */
export const DEMO_ACCOUNTS = [
  { role: 'citizen', email: 'demo@recyclinghub.app' },
  { role: 'partner', email: 'partner@recyclinghub.app' },
  { role: 'repair', email: 'repair@recyclinghub.app' },
  { role: 'courier', email: 'courier@recyclinghub.app' },
  { role: 'admin', email: 'operator@recyclinghub.app' },
];

export function applyDemoPassword(db, password = process.env.DEMO_PASSWORD) {
  // The courier account is generated with the partner network; give it a stable, memorable email.
  const courier = db.prepare("SELECT u.id, u.email FROM users u JOIN partners p ON p.id = u.partner_id WHERE p.name = 'GreenWheels Collections' ORDER BY u.id LIMIT 1").get();
  if (courier && courier.email !== 'courier@recyclinghub.app' && !db.prepare('SELECT 1 FROM users WHERE email = ?').get('courier@recyclinghub.app')) {
    db.prepare('UPDATE users SET email = ?, is_demo = 1 WHERE id = ?').run('courier@recyclinghub.app', courier.id);
  }
  if (!password) return 0;
  if (String(password).length < 8) { console.warn('[demo] DEMO_PASSWORD must be at least 8 characters; ignored'); return 0; }
  const hash = bcrypt.hashSync(String(password), 10);
  const upd = db.prepare('UPDATE users SET password_hash = ? WHERE email = ? AND deleted = 0');
  return DEMO_ACCOUNTS.reduce((n, a) => n + upd.run(hash, a.email).changes, 0);
}
