export function timeAgo(s) {
  if (!s) return '';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  const sec = Math.round((Date.now() - d.getTime()) / 1000);
  if (sec < 45) return 'just now';
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days} d ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const fmt = (n, d = 0) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const euro = (n) => (Number(n) > 0 ? `€${fmt(n, 2)}` : 'Free');

export const STATUS = {
  requested: { label: 'Requested', tone: 'amber' },
  accepted: { label: 'Accepted', tone: 'blue' },
  scheduled: { label: 'Scheduled', tone: 'violet' },
  in_transit: { label: 'On the way', tone: 'cyan' },
  completed: { label: 'Completed', tone: 'green' },
  rejected: { label: 'Declined', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: '' },
  active: { label: 'Active', tone: 'green' },
  reserved: { label: 'Reserved', tone: 'amber' },
  withdrawn: { label: 'Withdrawn', tone: '' },
  draft: { label: 'Needs a decision', tone: 'amber' },
  in_progress: { label: 'In progress', tone: 'blue' },
  listed: { label: 'Listed', tone: 'violet' },
};

export const ACTION_TONE = { reuse: 'green', donate: 'pink', sell: 'amber', repair: 'blue', recycle: 'violet' };
export const ACTION_ICON = { reuse: 'Repeat', donate: 'HeartHandshake', sell: 'Tag', repair: 'Wrench', recycle: 'Recycle' };

export function slots() {
  const out = [];
  const now = new Date();
  for (let d = 1; d <= 4; d++) {
    const day = new Date(now.getTime() + d * 86400e3);
    const label = d === 1 ? 'Tomorrow' : day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
    out.push(`${label} 09:00–11:00`, `${label} 13:00–15:00`, `${label} 17:00–19:00`);
  }
  return out;
}
