import { useState } from 'react';
import { motion } from 'framer-motion';
import { Area, Bar as RBar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useFetch, useLive } from '../lib/store.jsx';
import { timeAgo } from '../lib/util.js';
import { Count, Meter, Page, PageHead, SkeletonPage, Stagger, Tabs, ease, rise } from '../components/ui.jsx';
import { axis, tooltipStyle } from './Impact.jsx';

const SEV = { high: '#F7D9D2', medium: '#F6E6C6', low: '#DDE5FA' };
const HEALTH = { operational: 'leaf', fallback: 'sun', simulated: 'plum', degraded: 'sun', down: 'red' };

export default function Admin() {
  const { data, reload } = useFetch('/admin/overview');
  const audit = useFetch('/admin/audit?limit=40');
  const [tab, setTab] = useState('alerts');
  useLive(['request', 'item', 'partner', 'audit'], () => { reload(true); audit.reload(true); });
  if (!data) return <SkeletonPage />;
  const { stats, forecast, alerts, partners, funnel, health, ai_sources } = data;
  const chart = [...forecast.history.slice(-28).map((h) => ({ day: h.day.slice(5), actual: h.n })), ...forecast.forecast.map((f) => ({ day: f.day.slice(5), forecast: f.n }))];
  const busiest = partners.filter((p) => p.type !== 'courier').sort((a, b) => b.utilisation - a.utilisation).slice(0, 10);
  const hmax = Math.max(...stats.hierarchy.map((h) => h.n), 1);
  return (
    <Page>
      <PageHead label="Ecosystem operator · Athens pilot" title={['Command', <em key="e">centre.</em>]} lead="Material flows, partner load, verification and anti-gaming alerts across the pilot, in real time." />
      <Stagger className="stack s4">
        <motion.div variants={rise} className="ledger">
          <div><span className="label">kg CO₂e avoided</span><span className="num"><Count value={stats.co2_kg} /></span></div>
          <div><span className="label">kg from landfill</span><span className="num"><Count value={stats.kg_diverted} /></span></div>
          <div><span className="label">Kept at re-use level</span><span className="num"><Count value={stats.reuse_share} suffix="%" /></span></div>
          <div><span className="label">Forecast · 7 days</span><span className="num"><Count value={forecast.next7} /></span></div>
        </motion.div>
        <motion.div variants={rise} className="row wr" style={{ gap: 28 }}>
          {[['Citizens', stats.citizens], ['Partners', stats.partners], ['Items scanned', stats.items_scanned], ['Open requests', stats.open_requests], ['Active listings', stats.active_listings]].map(([l, v]) => (
            <div key={l} className="row" style={{ gap: 10 }}><span className="serif" style={{ fontSize: 30 }}><Count value={v} /></span><span className="label">{l}</span></div>
          ))}
        </motion.div>

        <motion.div variants={rise} className="split" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)' }}>
          <div className="card">
            <div className="section-title"><span className="h3">Demand &amp; forecast</span><span className="label">{forecast.method}</span></div>
            <div style={{ height: 270 }}>
              <ResponsiveContainer>
                <ComposedChart data={chart} margin={{ left: -22, right: 6, top: 6 }}>
                  <defs><linearGradient id="adm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#15140F" stopOpacity={0.14} /><stop offset="1" stopColor="#15140F" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid stroke="rgba(21,20,15,.07)" vertical={false} />
                  <XAxis dataKey="day" {...axis} interval={4} /><YAxis {...axis} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="actual" name="Requests" stroke="#15140F" strokeWidth={1.6} fill="url(#adm)" animationDuration={1300} />
                  <Line type="monotone" dataKey="forecast" name="Forecast" stroke="#FF5A1F" strokeWidth={2.2} strokeDasharray="5 5" dot={{ r: 2.5, fill: '#FF5A1F' }} animationDuration={1600} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="row wr" style={{ gap: 6 }}><span className="tag">MAE {forecast.mae}/day</span><span className="tag">trend {forecast.trend >= 0 ? '+' : ''}{forecast.trend}/day</span></div>
          </div>
          <div className="card">
            <div className="section-title"><span className="h3">Waste hierarchy mix</span></div>
            <div className="stack s2">
              {stats.hierarchy.map((h, i) => (
                <div key={h.action} className="stack" style={{ gap: 6 }}>
                  <div className="row between"><span className="title" style={{ fontSize: 15 }}>{h.label}</span><span className="mono-n small">{h.n} · {h.kg} kg</span></div>
                  <Meter value={h.n / hmax} color={h.color} delay={i * 0.08} />
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        <motion.div variants={rise} className="split">
          <div>
            <div className="row between wr" style={{ marginBottom: 8 }}>
              <h2 className="h2">{tab === 'alerts' ? 'Intelligent alerts' : 'Audit trail'}</h2>
              <Tabs id="atab" value={tab} onChange={setTab} options={[{ value: 'alerts', label: `Alerts · ${alerts.length}` }, { value: 'audit', label: 'Audit log' }]} />
            </div>
            {tab === 'alerts' ? (
              <div className="stack" style={{ gap: 8 }}>
                {alerts.length === 0 && <p className="small muted">No anomalies detected.</p>}
                {alerts.map((a, i) => (
                  <motion.div key={a.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05, ease }} style={{ padding: '14px 16px', borderRadius: 14, background: SEV[a.severity] }}>
                    <div className="row between"><strong className="small">{a.title}</strong><span className="label" style={{ color: 'var(--ink-2)' }}>{a.type}</span></div>
                    <div className="small muted" style={{ marginTop: 2 }}>{a.body}</div>
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="table-wrap" style={{ maxHeight: 380, overflow: 'auto' }} data-lenis-prevent>
                <table className="table">
                  <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
                  <tbody>{(audit.data || []).map((e) => <tr key={e.id}><td className="label" style={{ whiteSpace: 'nowrap' }}>{timeAgo(e.at)}</td><td className="small">{e.actor_label}</td><td><span className="tag">{e.action}</span></td><td className="tiny faint">{e.entity}{e.entity_id ? ` #${e.entity_id}` : ''}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
          <div>
            <div className="section-title"><h2 className="h2">Busiest partners</h2><span className="label">live load</span></div>
            <div className="stack s2">
              {busiest.map((p, i) => (
                <div key={p.id} className="stack" style={{ gap: 6 }}>
                  <div className="row between"><span className="small ellipsis" style={{ fontWeight: 600 }}>{p.name} <span className="faint">· {p.city}</span></span><span className="mono-n small">{p.load}/{p.capacity}</span></div>
                  <Meter value={p.utilisation / 100} delay={i * 0.04} color={p.utilisation >= 85 ? '#C2410C' : p.utilisation >= 60 ? '#D99A2B' : undefined} />
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        <motion.div variants={rise} className="grid g3">
          <div className="card">
            <div className="section-title"><span className="h3">Journey funnel</span></div>
            {[['Scanned', funnel.scanned], ['Plan chosen', funnel.planned], ['Completed', funnel.completed]].map(([l, v], i) => (
              <div key={l} className="stack" style={{ gap: 6, marginBottom: 14 }}>
                <div className="row between small"><span>{l}</span><span className="mono-n">{v} · {Math.round((v / Math.max(1, funnel.scanned)) * 100)}%</span></div>
                <Meter value={v / Math.max(1, funnel.scanned)} delay={i * 0.1} />
              </div>
            ))}
            <div className="label" style={{ marginTop: 6 }}>Recognition source</div>
            <div className="row wr" style={{ gap: 5, marginTop: 8 }}>{ai_sources.map((s) => <span key={s.source} className="tag">{s.source} · {s.n}{s.confidence ? ` · ${s.confidence}%` : ''}</span>)}</div>
          </div>
          <div className="card">
            <div className="section-title"><span className="h3">By area</span></div>
            <div style={{ height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={stats.byDistrict.slice(0, 9)} layout="vertical" margin={{ left: 4, right: 8 }}>
                  <XAxis type="number" hide /><YAxis type="category" dataKey="district" {...axis} width={96} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(21,20,15,.04)' }} />
                  <RBar dataKey="n" name="actions" radius={[0, 6, 6, 0]} barSize={11} animationDuration={1200}>
                    {stats.byDistrict.slice(0, 9).map((d, i) => <Cell key={d.district} fill={i === 0 ? '#FF5A1F' : '#15140F'} />)}
                  </RBar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card">
            <div className="section-title"><span className="h3">Integrations</span></div>
            <div className="list">
              {health.map((h) => (
                <div key={h.name} className="list-row" style={{ alignItems: 'flex-start', padding: '10px 0' }}>
                  <div className="grow"><div className="small" style={{ fontWeight: 600 }}>{h.name}</div><div className="tiny faint">{h.detail}</div></div>
                  <span className={`tag ${HEALTH[h.status]}`}>{h.status}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </Stagger>
    </Page>
  );
}

export { ease };
