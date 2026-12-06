/**
 * Domain knowledge for RecyclingHub.
 *
 * CO2e factors are INDICATIVE kg CO2e avoided per kg of material, derived from the
 * ranges published by WRAP (UK), UK DESNZ/DEFRA GHG conversion factors and the
 * US EPA WARM model. They are used for relative comparison and engagement, not
 * for carbon accounting. Replace with the latest official factors in production.
 */

export const ACTIONS = {
  reuse:   { label: 'Reuse / Swap', verb: 'Give it a new home', hierarchy: 'Prevention & re-use', rank: 5, base: 40, color: '#1F5D3E' },
  donate:  { label: 'Donate',       verb: 'Donate to a charity', hierarchy: 'Prevention & re-use', rank: 5, base: 50, color: '#D9576B' },
  sell:    { label: 'Sell',         verb: 'Sell on the marketplace', hierarchy: 'Prevention & re-use', rank: 5, base: 30, color: '#D99A2B' },
  repair:  { label: 'Repair',       verb: 'Repair it locally', hierarchy: 'Preparing for re-use', rank: 4, base: 45, color: '#3B63D6' },
  recycle: { label: 'Recycle',      verb: 'Recycle responsibly', hierarchy: 'Recycling', rank: 3, base: 20, color: '#7552C7' },
};

export const CONDITIONS = {
  new:    { label: 'Like new',   desc: 'Unused or barely used' },
  good:   { label: 'Good',       desc: 'Works well, light wear' },
  fair:   { label: 'Fair',       desc: 'Works, visible wear' },
  broken: { label: 'Broken',     desc: 'Does not work, likely fixable' },
  scrap:  { label: 'End of life', desc: 'Beyond repair / packaging' },
};

// reuse = kg CO2e avoided per kg when the item gets a second life (avoided new production)
// recycle = kg CO2e avoided per kg when the material is recycled instead of landfilled
export const CATEGORIES = {
  electronics:  { label: 'Small electronics', icon: 'Smartphone', weight: 1.2, value: 80, repairability: 0.75, reuse: 20, recycle: 2.0, actions: ['sell', 'donate', 'repair', 'reuse', 'recycle'], hazardous: false, gradient: ['#22d3ee', '#3b82f6'] },
  appliances:   { label: 'Home appliances',   icon: 'Microwave',  weight: 6,   value: 45, repairability: 0.7,  reuse: 6,  recycle: 1.5, actions: ['sell', 'donate', 'repair', 'reuse', 'recycle'], hazardous: false, gradient: ['#f97316', '#ef4444'] },
  furniture:    { label: 'Furniture',         icon: 'Armchair',   weight: 15,  value: 60, repairability: 0.6,  reuse: 2.5, recycle: 0.3, actions: ['sell', 'donate', 'repair', 'reuse', 'recycle'], hazardous: false, gradient: ['#d97706', '#92400e'] },
  clothing:     { label: 'Clothing & shoes',  icon: 'Shirt',      weight: 0.6, value: 15, repairability: 0.5,  reuse: 15, recycle: 1.0, actions: ['sell', 'donate', 'repair', 'reuse', 'recycle'], hazardous: false, gradient: ['#ec4899', '#8b5cf6'] },
  books_media:  { label: 'Books & media',     icon: 'BookOpen',   weight: 0.5, value: 6,  repairability: 0.2,  reuse: 1.5, recycle: 0.9, actions: ['sell', 'donate', 'reuse', 'recycle'], hazardous: false, gradient: ['#14b8a6', '#0d9488'] },
  toys:         { label: 'Toys & games',      icon: 'Puzzle',     weight: 0.8, value: 10, repairability: 0.4,  reuse: 4,  recycle: 1.0, actions: ['sell', 'donate', 'repair', 'reuse', 'recycle'], hazardous: false, gradient: ['#facc15', '#f97316'] },
  bikes_sports: { label: 'Bikes & sports',    icon: 'Bike',       weight: 9,   value: 70, repairability: 0.85, reuse: 5,  recycle: 1.8, actions: ['sell', 'donate', 'repair', 'reuse', 'recycle'], hazardous: false, gradient: ['#84cc16', '#16a34a'] },
  kitchenware:  { label: 'Kitchenware',       icon: 'CookingPot', weight: 1.2, value: 8,  repairability: 0.3,  reuse: 3,  recycle: 1.5, actions: ['sell', 'donate', 'reuse', 'recycle'], hazardous: false, gradient: ['#f43f5e', '#be123c'] },
  plastic:      { label: 'Plastic packaging', icon: 'CupSoda',    weight: 0.05, value: 0, repairability: 0,   reuse: 1.0, recycle: 1.5, actions: ['recycle', 'reuse'], hazardous: false, gradient: ['#38bdf8', '#6366f1'] },
  glass:        { label: 'Glass',             icon: 'Wine',       weight: 0.35, value: 0, repairability: 0,   reuse: 0.8, recycle: 0.3, actions: ['recycle', 'reuse'], hazardous: false, gradient: ['#2dd4bf', '#059669'] },
  metal:        { label: 'Metal & cans',      icon: 'Cylinder',   weight: 0.05, value: 0, repairability: 0,   reuse: 1.0, recycle: 9.0, actions: ['recycle'], hazardous: false, gradient: ['#94a3b8', '#475569'] },
  paper:        { label: 'Paper & cardboard', icon: 'Package',    weight: 0.4, value: 0,  repairability: 0,   reuse: 0.5, recycle: 0.9, actions: ['recycle', 'reuse'], hazardous: false, gradient: ['#ca8a04', '#a16207'] },
  batteries:    { label: 'Batteries',         icon: 'BatteryLow', weight: 0.05, value: 0, repairability: 0,   reuse: 0,   recycle: 1.0, actions: ['recycle'], hazardous: true,  gradient: ['#ef4444', '#7f1d1d'] },
};

export const PARTNER_TYPES = {
  recycling_center: { label: 'Recycling centre', actions: ['recycle'], color: '#7552C7', icon: 'Recycle' },
  repair_shop:      { label: 'Repair shop',      actions: ['repair'],  color: '#3B63D6', icon: 'Wrench' },
  charity:          { label: 'Charity',          actions: ['donate'],  color: '#D9576B', icon: 'HeartHandshake' },
  second_hand:      { label: 'Second-hand store', actions: ['sell', 'donate'], color: '#D99A2B', icon: 'Store' },
  courier:          { label: 'Collection courier', actions: [], color: '#1F5D3E', icon: 'Truck' },
};

export const LEVELS = [
  { name: 'Seedling', min: 0 },
  { name: 'Sprout', min: 250 },
  { name: 'Sapling', min: 750 },
  { name: 'Tree', min: 1500 },
  { name: 'Forest', min: 3000 },
  { name: 'Ecosystem Guardian', min: 6000 },
];

export function levelFor(points) {
  let idx = 0;
  LEVELS.forEach((l, i) => { if (points >= l.min) idx = i; });
  const cur = LEVELS[idx];
  const next = LEVELS[idx + 1] || null;
  const progress = next ? (points - cur.min) / (next.min - cur.min) : 1;
  return { index: idx, name: cur.name, min: cur.min, next: next?.name || null, nextMin: next?.min || null, progress: Math.max(0, Math.min(1, progress)) };
}

/** kg CO2e avoided by taking `action` for an item of `category` weighing `kg`. */
export function co2For(category, action, kg) {
  const c = CATEGORIES[category];
  if (!c) return 0;
  const f = action === 'recycle' ? c.recycle : action === 'repair' ? c.reuse * 0.85 : c.reuse;
  return Math.round(f * kg * 100) / 100;
}

/** Points are earned only on verified completion. Base by hierarchy + impact bonus, capped. */
export function pointsFor(category, action, kg) {
  const base = ACTIONS[action]?.base ?? 10;
  const bonus = Math.round(co2For(category, action, kg) * 2);
  return Math.min(500, base + bonus);
}

/* ------------------------------------------------------------------------------------------
 * Two streams (pilot design, revised after supervisor feedback):
 *  - ITEMS: bulky or higher-value goods where repair / sell / donate / recycle is a real choice.
 *    These get AI photo recognition PLUS a short condition check answered by the user,
 *    because a photo cannot reliably show whether something works.
 *  - RECYCLABLES: everyday low-value materials (bottles, cans, cardboard, glass, batteries).
 *    No photo at all: the citizen gets a drop-off pass and the recycling centre weighs the load.
 * ---------------------------------------------------------------------------------------- */
export const RECYCLABLES = ['plastic', 'glass', 'metal', 'paper', 'batteries'];
export const SCAN_CATEGORIES = Object.keys(CATEGORIES).filter((k) => !RECYCLABLES.includes(k));
export const isRecyclable = (category) => RECYCLABLES.includes(category);

export { CONDITION_CHECK, conditionFromCheck } from '../../shared/condition.js';

/* ------------------------------------------------------------------------------------------
 * Verified rewards and anti-gaming rules. Points are only ever written at a verification event:
 *  - drop-off / pickup: the partner scans the citizen's QR pass (or types its 6-character code);
 *  - recycling: the centre records the weight it actually received, and points follow that weight;
 *  - marketplace: the seller enters the buyer's hand-over code at the hand-over;
 *  - donation / repair: the charity or repair shop confirms receipt.
 * ---------------------------------------------------------------------------------------- */
export const RULES = {
  dailyPointsCap: 300,          // per citizen per day; verified actions above it still count for impact, not points
  passValidDays: 14,            // a drop-off pass expires
  maxRecyclableKg: { plastic: 25, glass: 40, metal: 25, paper: 40, batteries: 5 }, // per material per visit
  maxItemWeightFactor: 4,       // recorded weight may not exceed 4x the category's typical weight
  minItemWeightFactor: 0.05,
  marketplacePairDays: 30,      // the same buyer-seller pair earns marketplace points once per 30 days
  buyerPoints: 15,
};

/** Unambiguous 6-character code (no 0/O/1/I) for QR passes and hand-overs. */
export function handoverCode(randomBytes) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...randomBytes(6)].map((b) => A[b % A.length]).join('');
}

/** Points for a recycling visit from the weights the centre recorded, per material. */
export function recyclingPoints(weights) {
  let co2 = 0, kg = 0;
  for (const [m, w] of Object.entries(weights)) { co2 += co2For(m, 'recycle', w); kg += w; }
  co2 = Math.round(co2 * 100) / 100;
  kg = Math.round(kg * 100) / 100;
  // 2 points per kg plus the impact bonus; bulky loads are capped so a single visit cannot dominate.
  return { points: Math.min(150, Math.round(5 + kg * 2 + co2 * 2)), co2, kg };
}
