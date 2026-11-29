/**
 * Real-time event bus delivered over Server-Sent Events.
 * Channels: `user:<id>`, `partner:<id>`, `admin`, `public`.
 */
const channels = new Map();

export function subscribe(keys, res) {
  for (const k of keys) {
    if (!channels.has(k)) channels.set(k, new Set());
    channels.get(k).add(res);
  }
  return () => keys.forEach((k) => channels.get(k)?.delete(res));
}

export function publish(key, type, data = {}) {
  const subs = channels.get(key);
  if (!subs) return;
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of subs) {
    try { res.write(payload); } catch { /* client gone */ }
  }
}

export function connectionCount() {
  const all = new Set();
  for (const s of channels.values()) for (const r of s) all.add(r);
  return all.size;
}
