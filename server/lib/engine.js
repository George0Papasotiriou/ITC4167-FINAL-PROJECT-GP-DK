/**
 * RecyclingHub decision engine.
 *
 * Ranks the five possible next lives of an item with a transparent multi-criteria
 * score, anchored in the EU Waste Hierarchy (Directive 2008/98/EC, Art. 4):
 *   prevention & re-use  >  preparing for re-use (repair)  >  recycling  >  recovery  >  disposal
 *
 * score = 0.35·hierarchy + 0.40·feasibility + 0.15·local availability + 0.10·value fit
 * Every factor is returned so the UI can explain *why* an option ranks where it does.
 */
import { ACTIONS, CATEGORIES, co2For, pointsFor } from './catalog.js';
import { rankPartners } from './geo.js';

export const WEIGHTS = { hierarchy: 0.35, feasibility: 0.40, local: 0.15, value: 0.10 };

const FEASIBILITY = {
  sell:    { new: 1.0, good: 0.9,  fair: 0.5,  broken: 0.15, scrap: 0 },
  donate:  { new: 1.0, good: 0.95, fair: 0.55, broken: 0.05, scrap: 0 },
  reuse:   { new: 0.9, good: 0.9,  fair: 0.7,  broken: 0.1,  scrap: 0.05 },
  repair:  { new: 0.0, good: 0.2,  fair: 0.6,  broken: 1.0,  scrap: 0.1 },
  recycle: { new: 0.2, good: 0.3,  fair: 0.55, broken: 0.85, scrap: 1.0 },
};

// Which partner types fulfil an action. sell/reuse can also be done peer-to-peer on the marketplace.
const FULFILMENT = { recycle: ['recycling_center'], repair: ['repair_shop'], donate: ['charity', 'second_hand'], sell: ['second_hand'], reuse: [] };
const PEER_TO_PEER = new Set(['sell', 'reuse']);

export function recommend(item, { partners = [], origin = null } = {}) {
  const cat = CATEGORIES[item.category];
  if (!cat) throw new Error(`Unknown category: ${item.category}`);
  const condition = item.condition || 'good';
  const kg = Number(item.est_weight_kg) || cat.weight;
  const value = Number(item.est_value_eur ?? cat.value) || 0;
  const repairable = item.repairable ?? cat.repairability >= 0.5;

  const options = cat.actions.map((action) => {
    const a = ACTIONS[action];
    const hierarchy = a.rank / 5;

    let feasibility = FEASIBILITY[action][condition] ?? 0.5;
    if (action === 'repair') feasibility *= repairable ? Math.max(cat.repairability, 0.5) : cat.repairability * 0.5;
    if (item.hazardous && action !== 'recycle') feasibility *= 0.2;

    let valueFit;
    if (action === 'sell') valueFit = Math.min(1, value / 60);
    else if (action === 'repair') valueFit = Math.min(1, (value + 20) / 80);
    else if (action === 'donate') valueFit = value > 0 && value < 150 ? 0.8 : 0.5;
    else if (action === 'recycle') valueFit = value < 10 ? 0.9 : 0.4;
    else valueFit = 0.7;

    const types = FULFILMENT[action];
    const matches = types.length
      ? rankPartners(partners.filter((p) => types.includes(p.type) && p.accepts.includes(item.category)), origin).slice(0, 3)
      : [];
    let local;
    if (matches.length) local = matches[0].matchScore;
    else if (PEER_TO_PEER.has(action)) local = 0.7; // marketplace is always available
    else local = 0.1;

    const score = WEIGHTS.hierarchy * hierarchy + WEIGHTS.feasibility * feasibility + WEIGHTS.local * local + WEIGHTS.value * valueFit;
    const co2 = co2For(item.category, action, kg);
    return {
      action,
      label: a.label,
      verb: a.verb,
      hierarchy: a.hierarchy,
      color: a.color,
      score: Math.round(score * 100) / 100,
      factors: {
        hierarchy: round2(hierarchy),
        feasibility: round2(feasibility),
        local: round2(local),
        value: round2(valueFit),
      },
      co2_kg: co2,
      points: pointsFor(item.category, action, kg),
      channel: matches.length ? 'partner' : PEER_TO_PEER.has(action) ? 'marketplace' : 'none',
      partners: matches.map(({ id, name, type, district, city, photo, distance_km, matchScore, load, capacity, rating, far }) => ({ id, name, type, district, city, photo, distance_km, matchScore, load, capacity, rating, far: !!far })),
      reason: explain(action, condition, { feasibility, local, valueFit, value, matches, hazardous: item.hazardous }),
    };
  });

  // A hazardous item must never be recommended for anything but recycling.
  const viable = options.filter((o) => o.factors.feasibility > 0.04 && !(item.hazardous && o.action !== 'recycle'));
  viable.sort((a, b) => b.score - a.score);
  const best = viable[0] || options.find((o) => o.action === 'recycle');

  const couriers = rankPartners(partners.filter((p) => p.type === 'courier'), origin);
  return {
    best: best?.action,
    pickup_available: !!(couriers[0] && !couriers[0].far),
    options: viable.length ? viable : options,
    weights: WEIGHTS,
    framework: 'EU Waste Hierarchy (Directive 2008/98/EC, Art. 4)',
    summary: best ? `${best.verb}: it scores ${Math.round(best.score * 100)}/100 and avoids ~${best.co2_kg} kg CO₂e.` : 'No viable option found.',
  };
}

function explain(action, condition, f) {
  const parts = [];
  if (f.hazardous && action === 'recycle') parts.push('Hazardous materials must go to a certified collection point');
  if (f.feasibility >= 0.8) parts.push(`ideal for an item in ${condition} condition`);
  else if (f.feasibility <= 0.2) parts.push(`unlikely to work for an item in ${condition} condition`);
  if (action === 'sell' && f.value >= 30) parts.push(`it still has resale value (~€${Math.round(f.value)})`);
  if (action === 'sell' && f.value < 8) parts.push('low resale value');
  if (f.matches.length) parts.push(`${f.matches[0].name} is ${f.matches[0].distance_km} km away with capacity`);
  else if (action === 'sell' || action === 'reuse') parts.push('handled peer-to-peer on the marketplace');
  else parts.push('no partner nearby accepts this right now');
  const s = parts.join('; ');
  return s.charAt(0).toUpperCase() + s.slice(1) + '.';
}

const round2 = (n) => Math.round(n * 100) / 100;
