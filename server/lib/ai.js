/**
 * Server-side item recognition with JSON-schema structured output.
 *   1. Gemini (GEMINI_API_KEY) is the primary model.
 *   2. Claude vision (ANTHROPIC_API_KEY) is the fallback when Gemini is not configured or fails.
 *   3. With neither key, the client falls back to TensorFlow.js MobileNet in the browser.
 * The AI only suggests the category and a condition hint; the user's condition check decides.
 */
import Anthropic from '@anthropic-ai/sdk';
import { CATEGORIES, CONDITIONS } from './catalog.js';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.7-flash';
let client = null;

const geminiOn = () => Boolean(process.env.GEMINI_API_KEY);
const claudeOn = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const aiEnabled = () => geminiOn() || claudeOn();
export const aiProviders = () => [geminiOn() && `Gemini ${GEMINI_MODEL}`, claudeOn() && `Claude ${MODEL}`].filter(Boolean);
export const aiModel = () => aiProviders().join(' → fallback ') || null;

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

const SYSTEM = `You are the item-recognition service of RecyclingHub, a circular-economy platform piloting in the Municipality of Athens, Greece.
Look at the photo of an unwanted item and describe it precisely so the platform can decide whether it should be sold, donated, repaired, reused or recycled.
Bottles, cans, glass, paper and batteries are everyday recyclables: classify them in their material category.
Judge condition only from what is visible (it is only a hint; the user confirms it); when unsure, pick the more conservative condition and lower confidence.
Category definitions: ${Object.entries(CATEGORIES).map(([k, v]) => `${k} = ${v.label}`).join('; ')}.
Condition scale: ${Object.entries(CONDITIONS).map(([k, v]) => `${k} = ${v.desc}`).join('; ')}.`;

function parseImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw Object.assign(new Error('Expected a base64 image data URL'), { status: 400 });
  return { mime: m[1], data: m[2] };
}

function tidy(out, source, model) {
  if (!CATEGORIES[out.category]) out.category = 'electronics';
  if (!CONDITIONS[out.condition]) out.condition = 'good';
  out.confidence = Math.max(0, Math.min(1, Number(out.confidence) || 0.5));
  return { ...out, source, model };
}

/** Gemini first; Claude takes over if Gemini is missing or errors. */
export async function identifyItem(dataUrl) {
  if (!aiEnabled()) throw Object.assign(new Error('AI not configured'), { status: 501 });
  parseImage(dataUrl);
  if (geminiOn()) {
    try {
      return await identifyWithGemini(dataUrl);
    } catch (e) {
      if (!claudeOn()) throw e;
      console.warn('[ai] Gemini failed, falling back to Claude:', e.message);
    }
  }
  return identifyWithClaude(dataUrl);
}

export async function identifyWithGemini(dataUrl) {
  const img = parseImage(dataUrl);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: img.mime, data: img.data } }, { text: 'Identify this item for RecyclingHub.' }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: SCHEMA, temperature: 0.2 },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`Gemini ${res.status}: ${body.error?.message || 'request failed'}`), { status: 502 });
  const cand = body.candidates?.[0];
  const text = (cand?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text) throw Object.assign(new Error(`Gemini returned no answer (${cand?.finishReason || body.promptFeedback?.blockReason || 'empty'})`), { status: 502 });
  return tidy(JSON.parse(text), 'gemini', body.modelVersion || GEMINI_MODEL);
}

export async function identifyWithClaude(dataUrl) {
  if (!claudeOn()) throw Object.assign(new Error('Claude not configured'), { status: 501 });
  const img = parseImage(dataUrl);
  client ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });

  const params = {
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: img.mime, data: img.data } },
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
  return tidy(JSON.parse(text), 'claude', response.model);
}
