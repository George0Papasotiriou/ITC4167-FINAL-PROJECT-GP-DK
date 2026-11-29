/**
 * Item recognition with Claude vision + JSON-schema structured output.
 * Only used when ANTHROPIC_API_KEY is configured; otherwise the client falls back
 * to TensorFlow.js MobileNet running in the browser.
 */
import Anthropic from '@anthropic-ai/sdk';
import { CATEGORIES, CONDITIONS } from './catalog.js';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
let client = null;

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const aiModel = () => MODEL;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_item', 'item_name', 'category', 'material', 'condition', 'condition_notes', 'est_weight_kg', 'est_value_eur', 'repairable', 'hazardous', 'confidence', 'tags'],
  properties: {
    is_item: { type: 'boolean', description: 'false if the photo does not show a physical item that someone could discard' },
    item_name: { type: 'string', description: 'Short human name, e.g. "Samsung Galaxy phone" or "PET water bottle"' },
    category: { type: 'string', enum: Object.keys(CATEGORIES) },
    material: { type: 'string', description: 'Primary material(s)' },
    condition: { type: 'string', enum: Object.keys(CONDITIONS) },
    condition_notes: { type: 'string', description: 'One sentence describing visible condition' },
    est_weight_kg: { type: 'number' },
    est_value_eur: { type: 'number', description: 'Realistic second-hand value in Greece, 0 if none' },
    repairable: { type: 'boolean' },
    hazardous: { type: 'boolean', description: 'true for batteries, e-waste with lithium cells leaking, chemicals' },
    confidence: { type: 'number', description: '0 to 1' },
    tags: { type: 'array', items: { type: 'string' } },
  },
};

const SYSTEM = `You are the item-recognition service of RecyclingHub, a circular-economy platform in Athens, Greece.
Look at the photo of an unwanted item and describe it precisely so the platform can decide whether it should be sold, donated, repaired, reused or recycled.
Judge condition only from what is visible; when unsure, pick the more conservative condition and lower confidence.
Category definitions: ${Object.entries(CATEGORIES).map(([k, v]) => `${k} = ${v.label}`).join('; ')}.
Condition scale: ${Object.entries(CONDITIONS).map(([k, v]) => `${k} = ${v.desc}`).join('; ')}.`;

export async function identifyWithClaude(dataUrl) {
  if (!aiEnabled()) throw Object.assign(new Error('AI not configured'), { status: 501 });
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw Object.assign(new Error('Expected a base64 image data URL'), { status: 400 });
  client ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });

  const params = {
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
        { type: 'text', text: 'Identify this item for RecyclingHub.' },
      ],
    }],
  };

  let response;
  try {
    // Server-side refusal fallback keeps the scanner working if a safety classifier declines.
    response = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (err) {
    if (err instanceof Anthropic.BadRequestError) response = await client.messages.create(params);
    else throw err;
  }

  if (response.stop_reason === 'refusal') throw Object.assign(new Error('The AI declined to analyse this image'), { status: 422 });
  const text = response.content.find((b) => b.type === 'text')?.text;
  const out = JSON.parse(text);
  if (!CATEGORIES[out.category]) out.category = 'electronics';
  out.confidence = Math.max(0, Math.min(1, Number(out.confidence) || 0.5));
  return { ...out, source: 'claude', model: response.model };
}
