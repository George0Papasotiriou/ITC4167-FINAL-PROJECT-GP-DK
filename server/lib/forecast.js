/**
 * Holt's linear (double) exponential smoothing.
 * level_t = α·y_t + (1−α)(level_{t−1} + trend_{t−1})
 * trend_t = β(level_t − level_{t−1}) + (1−β)·trend_{t−1}
 * forecast_{t+h} = level_t + h·trend_t
 */
export function holt(series, { alpha = 0.4, beta = 0.2, horizon = 7 } = {}) {
  const ys = series.map(Number);
  if (ys.length === 0) return { forecast: Array(horizon).fill(0), level: 0, trend: 0, mae: 0 };
  if (ys.length === 1) return { forecast: Array(horizon).fill(ys[0]), level: ys[0], trend: 0, mae: 0 };
  let level = ys[0];
  let trend = ys[1] - ys[0];
  let absErr = 0;
  for (let t = 1; t < ys.length; t++) {
    const predicted = level + trend;
    absErr += Math.abs(ys[t] - predicted);
    const prevLevel = level;
    level = alpha * ys[t] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }
  const forecast = Array.from({ length: horizon }, (_, h) => Math.max(0, Math.round((level + (h + 1) * trend) * 10) / 10));
  return { forecast, level, trend, mae: Math.round((absErr / (ys.length - 1)) * 100) / 100 };
}

/** Turn rows of {day:'YYYY-MM-DD', n} into a dense array covering the last `days` days. */
export function denseDaily(rows, days, today = new Date()) {
  const map = new Map(rows.map((r) => [r.day, Number(r.n)]));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    out.push({ day: key, n: map.get(key) || 0 });
  }
  return out;
}

export function futureDays(n, today = new Date()) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() + i + 1);
    return d.toISOString().slice(0, 10);
  });
}
