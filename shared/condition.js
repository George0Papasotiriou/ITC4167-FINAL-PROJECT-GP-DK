/**
 * Shared by the server (validation) and the client (live preview of the derived condition).
 */
/** The user's condition check. Answers are the source of truth; the AI's guess is only a hint. */
export const CONDITION_CHECK = {
  usable: { label: 'Can it be used as it is?', options: { yes: 'Yes, it works', partly: 'Partly', no: 'No' } },
  wear: { label: 'How does it look?', options: { like_new: 'Like new', light: 'Light wear', heavy: 'Heavy wear' } },
  complete: { label: 'Is anything missing?', options: { yes: 'Complete', no: 'Parts missing' } },
};

export function conditionFromCheck(check) {
  const c = check || {};
  for (const [k, q] of Object.entries(CONDITION_CHECK)) if (!(c[k] in q.options)) return null;
  if (c.usable === 'no') return c.wear === 'heavy' ? 'scrap' : 'broken';
  if (c.usable === 'partly') return 'broken';
  if (c.wear === 'heavy') return 'fair';
  if (c.wear === 'like_new') return c.complete === 'yes' ? 'new' : 'good';
  return c.complete === 'yes' ? 'good' : 'fair';
}
