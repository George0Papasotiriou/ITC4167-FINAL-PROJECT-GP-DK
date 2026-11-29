import { useState } from 'react';
import { motion } from 'framer-motion';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Copy } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, useFetch, useLive } from '../lib/store.jsx';
import { celebrate } from '../lib/fx.js';
import { timeAgo } from '../lib/util.js';
import { Avatar, Button, Count, Empty, Meter, Modal, Page, PageHead, SkeletonPage, Stagger, Tabs, ease, rise } from '../components/ui.jsx';

export const tooltipStyle = { background: '#15140F', border: 0, borderRadius: 10, color: '#F6F2EA', boxShadow: '0 16px 30px -12px rgba(21,20,15,.6)', fontSize: 12.5, fontFamily: 'JetBrains Mono, monospace' };
export const axis = { stroke: '#858073', fontSize: 11, tickLine: false, axisLine: false, fontFamily: 'JetBrains Mono, monospace' };

export default function Impact() {
  const { meta } = useApp();
  const impact = useFetch('/me/impact');
  const [tab, setTab] = useState('overview');
  useLive(['points'], () => impact.reload(true));
  if (!impact.data) return <SkeletonPage />;
  return (
    <Page>
      <PageHead label="Sustainability ledger" title={['Your', <em key="e">impact.</em>]} lead="Every number here was confirmed by a real hand-over: no points for intentions.">
        <Tabs id="imp" value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview' }, { value: 'rewards', label: 'Rewards' }, { value: 'leaders', label: 'Leaderboard' }, { value: 'history', label: 'Ledger' }]} />
      </PageHead>
      <motion.div key={tab} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease }}>
        {tab === 'overview' && <Overview d={impact.data} meta={meta} />}
        {tab === 'rewards' && <Rewards />}
        {tab === 'leaders' && <Leaders />}
        {tab === 'history' && <Ledger />}
      </motion.div>
    </Page>
  );
}

function Overview({ d, meta }) {
  const levels = meta?.levels || [];
  const max = Math.max(...d.byAction.map((a) => a.n), 1);
  return (
    <Stagger className="stack s4">
      <motion.div variants={rise} className="ledger">
        <div><span className="label">Points</span><span className="num"><Count value={d.points} /></span></div>
        <div><span className="label">kg CO₂e avoided</span><span className="num"><Count value={d.co2_kg} decimals={1} /></span></div>
        <div><span className="label">kg diverted</span><span className="num"><Count value={d.kg_diverted} decimals={1} /></span></div>
        <div><span className="label">Week streak</span><span className="num"><Count value={d.streak_weeks} /></span></div>
      </motion.div>

      <motion.div variants={rise}>
        <div className="section-title"><h2 className="h2">Growth</h2><span className="label">{d.level.next ? `${d.level.nextMin - d.points} pts to ${d.level.next}` : 'Top level'}</span></div>
        <div style={{ position: 'relative', padding: '34px 0 10px' }}>
          <div style={{ height: 2, background: 'var(--paper-2)' }} />
          <motion.div initial={{ width: 0 }} animate={{ width: `${((d.level.index + d.level.progress) / Math.max(1, levels.length - 1)) * 100}%` }} transition={{ duration: 1.8, ease, delay: 0.2 }} style={{ position: 'absolute', top: 34, left: 0, height: 2, background: 'var(--signal)' }} />
          <div style={{ position: 'absolute', inset: '24px 0 0', display: 'flex', justifyContent: 'space-between' }}>
            {levels.map((l, i) => (
              <div key={l.name} className="stack" style={{ alignItems: i === 0 ? 'flex-start' : i === levels.length - 1 ? 'flex-end' : 'center', gap: 8 }}>
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.1, type: 'spring' }} style={{ width: 20, height: 20, borderRadius: 20, background: i <= d.level.index ? 'var(--ink)' : 'var(--card)', boxShadow: i <= d.level.index ? 'none' : 'inset 0 0 0 1.5px var(--line-2)' }} />
                <span className={i === d.level.index ? 'serif' : 'label hide-sm'} style={i === d.level.index ? { fontSize: 22, fontStyle: 'italic', whiteSpace: 'nowrap' } : undefined}>{l.name}</span>
                <span className={`mono-n tiny faint ${i === d.level.index ? '' : 'hide-sm'}`}>{l.min}</span>
              </div>
            ))}
          </div>
          <div style={{ height: 70 }} />
        </div>
      </motion.div>

      <motion.div variants={rise} className="split" style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr)' }}>
        <div className="card">
          <div className="section-title"><span className="h3">Month by month</span><span className="label">points · kg CO₂e</span></div>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <AreaChart data={d.monthly} margin={{ left: -20, right: 8, top: 8 }}>
                <defs><linearGradient id="ip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF5A1F" stopOpacity={0.25} /><stop offset="1" stopColor="#FF5A1F" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="rgba(21,20,15,.07)" vertical={false} />
                <XAxis dataKey="month" {...axis} /><YAxis {...axis} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: '#15140F', strokeDasharray: '3 3' }} />
                <Area type="monotone" dataKey="points" stroke="#FF5A1F" strokeWidth={2} fill="url(#ip)" animationDuration={1600} />
                <Area type="monotone" dataKey="co2" name="kg CO₂e" stroke="#15140F" strokeWidth={1.5} fill="transparent" animationDuration={1800} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <div className="section-title"><span className="h3">Your hierarchy</span><span className="label">actions</span></div>
          <div className="stack s2">
            {d.byAction.map((a, i) => (
              <div key={a.action} className="stack" style={{ gap: 6 }}>
                <div className="row between"><span className="title" style={{ fontSize: 15 }}>{a.label}</span><span className="mono-n small">{a.n} · {a.co2} kg</span></div>
                <Meter value={a.n / max} color={a.color} delay={0.1 + i * 0.08} />
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      <motion.div variants={rise}>
        <div className="section-title"><h2 className="h2">Stamps collected</h2><span className="label">{d.badges.filter((b) => b.earned).length} / {d.badges.length}</span></div>
        <div className="grid g4" style={{ gap: 26 }}>
          {d.badges.map((b, i) => (
            <motion.div key={b.id} className="stack" style={{ alignItems: 'center', textAlign: 'center', gap: 10, opacity: b.earned ? 1 : 0.4 }} initial={{ opacity: 0, scale: 0.7, rotate: -20 }} animate={{ opacity: b.earned ? 1 : 0.4, scale: 1, rotate: 0 }} transition={{ delay: 0.1 + i * 0.06, type: 'spring', stiffness: 200, damping: 16 }} whileHover={b.earned ? { rotate: -6, scale: 1.05 } : {}}>
              <div className="stamp" style={{ color: b.earned ? ['var(--leaf)', 'var(--signal)', 'var(--sky)', 'var(--plum)'][i % 4] : 'var(--ink-3)', transform: `rotate(${(i % 3) * 7 - 7}deg)` }}><span>{b.earned ? 'Earned' : 'Locked'}<b>{b.title.split(' ')[0]}</b>{b.title.split(' ').slice(1).join(' ') || '★'}</span></div>
              <span className="small muted" style={{ maxWidth: 160 }}>{b.desc}</span>
            </motion.div>
          ))}
        </div>
      </motion.div>
    </Stagger>
  );
}

function Rewards() {
  const { data, reload } = useFetch('/rewards');
  const { setBalance, toast } = useApp();
  const [code, setCode] = useState(null);
  const [busy, setBusy] = useState(null);
  if (!data) return <SkeletonPage />;
  const redeem = async (r) => {
    setBusy(r.id);
    try { const res = await api.post(`/rewards/${r.id}/redeem`); setBalance(res.balance); setCode({ ...res, reward: r }); celebrate('big'); reload(true); } catch (e) { toast({ kind: 'warning', title: e.message }); } finally { setBusy(null); }
  };
  return (
    <div className="stack s3">
      <div className="row between wr"><span className="label">Balance</span><span className="num" style={{ fontSize: 64 }}><Count value={data.balance} /> <span className="serif" style={{ fontSize: 26 }}>pts</span></span></div>
      <div className="grid g3">
        {data.rewards.map((r, i) => {
          const can = data.balance >= r.cost;
          return (
            <motion.div key={r.id} className="passport" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.6, ease }}>
              <span className="hole" style={{ left: 'auto', right: 14 }} />
              <span className="label">{r.partner_name || 'RecyclingHub'} · {r.stock} left</span>
              <div className="h3">{r.title}</div>
              <p className="small muted" style={{ flex: 1 }}>{r.description}</p>
              <div className="perf" />
              <div className="row between">
                <span className="num" style={{ fontSize: 34 }}>{r.cost}<span className="label" style={{ marginLeft: 6 }}>pts</span></span>
                <Button size="sm" variant={can ? 'signal' : 'ghost'} disabled={!can} loading={busy === r.id} onClick={() => redeem(r)}>{can ? 'Redeem' : `${r.cost - data.balance} to go`}</Button>
              </div>
            </motion.div>
          );
        })}
      </div>
      {data.redemptions.length > 0 && (
        <div><div className="section-title"><span className="h3">Your vouchers</span></div>
          <div className="list">{data.redemptions.map((r) => <div key={r.code} className="list-row"><span className="grow title" style={{ fontSize: 15 }}>{r.title}</span><span className="label">{timeAgo(r.at)}</span><span className="tag ink">{r.code}</span></div>)}</div>
        </div>
      )}
      <Modal open={!!code} onClose={() => setCode(null)}>
        {code && (
          <div className="stack s2" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 10 }}>
            <motion.div className="stamp" style={{ color: 'var(--signal)' }} initial={{ scale: 2.2, rotate: -50, opacity: 0 }} animate={{ scale: 1, rotate: -12, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 13 }}><span>Redeemed<b>Enjoy</b>{new Date().getFullYear()}</span></motion.div>
            <div className="h2">{code.reward.title}</div>
            <p className="small muted">Show this code to the partner.</p>
            <motion.div className="mono-n" initial={{ letterSpacing: '0.5em', opacity: 0 }} animate={{ letterSpacing: '0.14em', opacity: 1 }} transition={{ duration: 0.9, ease }} style={{ fontSize: 30, padding: '16px 24px', borderRadius: 12, background: 'var(--ink)', color: 'var(--paper-hi)' }}>{code.code}</motion.div>
            <div className="row"><Button variant="ghost" icon={Copy} onClick={() => navigator.clipboard?.writeText(code.code)}>Copy</Button><Button onClick={() => setCode(null)}>Done</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Leaders() {
  const { data } = useFetch('/leaderboard');
  if (!data) return <SkeletonPage />;
  return (
    <div>
      <div className="section-title"><span className="h3">Last 30 days</span><span className="label">names shortened for privacy</span></div>
      <div className="list" style={{ borderTop: '1px solid var(--ink)' }}>
        {data.map((u, i) => (
          <motion.div key={u.id} className="list-row" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04, duration: 0.5, ease }} style={u.me ? { background: 'var(--signal-soft)', paddingLeft: 12 } : undefined}>
            <span className="serif" style={{ width: 44, fontSize: i < 3 ? 40 : 26, lineHeight: 0.8, color: i === 0 ? 'var(--signal)' : 'var(--ink)' }}>{i + 1}</span>
            <Avatar name={u.name} hue={u.avatar_hue} size={36} />
            <div className="grow"><div className="title" style={{ fontSize: 15 }}>{u.name}</div><div className="small faint">{u.district}</div></div>
            <span className="label hide-m">{u.co2} kg CO₂e</span>
            <span className="num" style={{ fontSize: 30, width: 80, textAlign: 'right' }}>{u.pts}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function Ledger() {
  const { data } = useFetch('/me/ledger');
  if (!data) return <SkeletonPage />;
  if (!data.length) return <Empty title="No entries yet" />;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>When</th><th>Entry</th><th className="hide-m">Reference</th><th className="hide-m">CO₂e</th><th style={{ textAlign: 'right' }}>Points</th></tr></thead>
        <tbody>
          {data.map((e) => (
            <tr key={e.id}>
              <td className="label">{timeAgo(e.at)}</td>
              <td>{e.reason}</td>
              <td className="mono-n tiny faint hide-m">{e.ref || '—'}</td>
              <td className="mono-n small hide-m">{e.co2_kg ? `${e.co2_kg} kg` : '—'}</td>
              <td className="mono-n" style={{ textAlign: 'right', color: e.delta > 0 ? 'var(--leaf)' : 'var(--signal)' }}>{e.delta > 0 ? '+' : ''}{e.delta}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
