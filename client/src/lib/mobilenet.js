/**
 * Edge AI fallback: TensorFlow.js MobileNet v2 running entirely in the browser.
 * ImageNet labels are mapped to RecyclingHub categories with keyword rules.
 * Loaded lazily so it never slows down the first page load.
 */
let modelPromise = null;

export function loadMobileNet() {
  modelPromise ??= (async () => {
    const tf = await import('@tensorflow/tfjs');
    await tf.ready();
    const mobilenet = await import('@tensorflow-models/mobilenet');
    return mobilenet.load({ version: 2, alpha: 1.0 });
  })();
  return modelPromise;
}

const RULES = [
  ['electronics', ['cellular telephone', 'cellphone', 'mobile phone', 'laptop', 'notebook', 'ipod', 'monitor', 'screen', 'desktop computer', 'mouse', 'keyboard', 'remote control', 'joystick', 'hand-held computer', 'modem', 'loudspeaker', 'headphone', 'camera', 'television', 'cd player', 'tape player', 'radio', 'printer', 'projector', 'power drill', 'digital watch', 'switch', 'reflex camera']],
  ['appliances', ['microwave', 'toaster', 'washer', 'refrigerator', 'vacuum', 'espresso maker', 'coffeemaker', 'iron', 'hair dryer', 'blow dryer', 'electric fan', 'space heater', 'dishwasher', 'stove', 'rotisserie', 'waffle iron', 'sewing machine', 'electric kettle', 'crock pot']],
  ['furniture', ['chair', 'couch', 'sofa', 'table', 'desk', 'wardrobe', 'bookcase', 'chest', 'cradle', 'crib', 'bench', 'chiffonier', 'four-poster', 'cabinet', 'lamp', 'shade', 'quilt', 'studio couch', 'throne', 'shoji', 'window shade']],
  ['clothing', ['jersey', 't-shirt', 'sweatshirt', 'jean', 'cardigan', 'suit', 'skirt', 'coat', 'running shoe', 'sandal', 'boot', 'loafer', 'sock', 'hat', 'sombrero', 'bow tie', 'jacket', 'kimono', 'pajama', 'swimming trunks', 'bikini', 'apron', 'brassiere', 'clog', 'wool', 'poncho', 'stole', 'abaya', 'gown', 'backpack', 'purse', 'mitten']],
  ['books_media', ['book jacket', 'comic book', 'binder', 'menu', 'crossword']],
  ['toys', ['teddy', 'toy', 'puzzle', 'balloon', 'yo-yo', 'pinwheel', 'rubber eraser', 'piggy bank']],
  ['bikes_sports', ['bicycle', 'tricycle', 'mountain bike', 'unicycle', 'tennis ball', 'basketball', 'soccer ball', 'volleyball', 'rugby ball', 'dumbbell', 'barbell', 'ski', 'snowboard', 'racket', 'skateboard', 'scooter', 'golf ball', 'baseball', 'helmet', 'punching bag']],
  ['kitchenware', ['frying pan', 'wok', 'teapot', 'coffee mug', 'cup', 'pot', 'mixing bowl', 'plate', 'dutch oven', 'spatula', 'ladle', 'caldron', 'strainer', 'measuring cup', 'saltshaker', 'can opener', 'corkscrew', 'wooden spoon', 'tray']],
  ['glass', ['beer bottle', 'wine bottle', 'beer glass', 'goblet', 'red wine', 'vase', 'whiskey jug']],
  ['plastic', ['water bottle', 'pop bottle', 'plastic bag', 'water jug', 'pill bottle', 'lotion', 'soap dispenser', 'bucket', 'shower cap']],
  ['metal', ['tin', 'can ', 'beer can', 'milk can', 'nail', 'chain', 'padlock']],
  ['paper', ['carton', 'envelope', 'packet', 'paper towel', 'toilet tissue', 'cardboard', 'box', 'notebook paper', 'newspaper']],
  ['batteries', ['battery']],
];

export function mapLabel(label) {
  const l = ` ${label.toLowerCase()} `;
  for (const [cat, words] of RULES) if (words.some((w) => l.includes(w))) return cat;
  return null;
}

export async function classifyLocally(canvas) {
  const model = await loadMobileNet();
  const preds = await model.classify(canvas, 5);
  let category = null;
  let confidence = 0;
  for (const p of preds) {
    const c = mapLabel(p.className);
    if (c) { category = c; confidence = p.probability; break; }
  }
  const top = preds[0];
  const name = (top?.className || 'Item').split(',')[0];
  return {
    source: 'mobilenet',
    item_name: name.charAt(0).toUpperCase() + name.slice(1),
    category,
    confidence: category ? Math.min(0.95, confidence + 0.15) : top?.probability || 0,
    labels: preds.map((p) => ({ label: p.className.split(',')[0], p: Math.round(p.probability * 100) })),
  };
}
