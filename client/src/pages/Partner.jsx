import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bar as RBar, BarChart, CartesianGrid, ComposedChart, Area, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, CircleCheck, Clock, MapPin, QrCode, Scale, SlidersHorizontal, Truck, X } from 'lucide-react';
import VerifyPass from '../components/VerifyPass.jsx';
import { api } from '../lib/api.js';
import { useApp, useFetch, useLive } from '../lib/store.jsx';
import { timeAgo } from '../lib/util.js';
import { Button, Count, Empty, Meter, Modal, Page, PageHead, Photo, SkeletonPage, Stagger, Status, Tabs, ease, itemSrc, rise } from '../components/ui.jsx';
import { axis, tooltipStyle } from './Impact.jsx';

const actionsFor = (r) => {
  if (r.as_courier) return ['accepted', 'scheduled'].includes(r.status) ? [['in_transit', 'Collected', Truck]] : [];
  return (NEXT[r.status] || []).filter(([s]) => s !== 'in_transit' || r.mode === 'pickup');
};
const NEXT = {
  requested: [['accepted', 'Accept', Check], ['rejected', 'Decline', X]],
  accepted: [['scheduled', 'Schedule', Clock], ['completed', 'Complete', CircleCheck]],
  scheduled: [['in_transit', 'Collected', Truck], ['completed', 'Complete', CircleCheck]],
  in_transit: [['completed', 'Complete', CircleCheck]],
};

export default function Partner() {
  const { data, reload } = useFetch('/partner/overview');
  const { toast, meta } = useApp();
  const [tab, setTab] = useState('open');
  const [busy, setBusy] = useState(null);
  const [fresh, setFresh] = useState(null);
  const [settings, setSettings] = useState(false);
  const [verify, setVerify] = useState(null); // { request, to } or {} for a counter scan
  useLive(['request'], (_t, d) => { reload(true); if (d.status === 'requested') setFresh(d.id); });
  const rows = useMemo(() => {
    const r = data?.requests || [];
    if (tab === 'open') return r.filter((x) => ['requested', 'accepted', 'scheduled', 'in_transit'].includes(x.status));
    if (tab === 'new') return r.filter((x) => x.status === 'requested');
    return r.filter((x) => ['completed', 'rejected', 'cancelled'].includes(x.status));
  }, [data, tab]);
  if (!data) return <SkeletonPage />;
  const { partner, forecast, insights, alerts } = data;
  const util = partner.capacity ? partner.load / partner.capacity : 0;
  const chart = [...forecast.history.slice(-21).map((h) => ({ day: h.day.slice(5), actual: h.n })), ...forecast.forecast.map((f) => ({ day: f.day.slice(5), forecast: f.n }))];
  const move = async (r, status) => {
    // Collection and completion are verification steps: they go through the QR/code (and scale) dialog.
    if (status === 'in_transit' || status === 'completed') return setVerify({ request: r, to: status });
    setBusy(`${r.id}-${status}`);
    try {
      await api.post(`/partner/requests/${r.id}/status`, { status, slot: status === 'scheduled' ? r.slot || 'Tomorrow 10:00–12:00' : undefined, note: status === 'rejected' ? 'Cannot accept this item right now' : undefined });
      toast({ kind: status === 'completed' ? 'success' : 'info', title: `${r.code} · ${status.replace('_', ' ')}`, body: status === 'completed' ? `Citizen credited +${r.points_awarded} pts` : undefined });
      reload(true);
    } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(null); }
  };

  return (
    <Page>
      <PageHead label={`${meta?.partnerTypes?.[partner.type]?.label || 'Partner'} · ${partner.district}`} title={partner.name} lead={`Partner portal · Athens pilot. ${partner.description || ''} Scan a citizen's pass to verify a drop-off; points are only credited when you do.`}>
        <Button variant="signal" icon={QrCode} onClick={() => setVerify({})}>Verify a pass</Button>
        <Button variant="ghost" icon={SlidersHorizontal} onClick={() => setSettings(true)}>Capacity &amp; categories</Button>
      </PageHead>
      <Stagger className="stack s4">
        {alerts.length > 0 && (
          <motion.div variants={rise} className="stack" style={{ gap: 8 }}>
            {alerts.map((a) => (
              <div key={a.title} className="row" style={{ padding: '14px 18px', borderRadius: 14, background: a.severity === 'high' ? '#F7D9D2' : '#F6E6C6', gap: 14 }}>
                <span className="label" style={{ color: 'var(--ink)' }}>AI alert</span>
                <div style={{ flex: 1 }}><strong className="small">{a.title}</strong> <span className="small muted">{a.body}</span></div>
              </div>
            ))}
          </motion.div>
        )}
        <motion.div variants={rise} className="ledger">
          <div><span className="label">New requests</span><span className="num"><Count value={data.requests.filter((r) => r.status === 'requested').length} /></span></div>
          <div><span className="label">Capacity used</span><span className="num"><Count value={Math.round(util * 100)} suffix="%" /></span><Meter value={util} color={util > 0.85 ? '#C2410C' : util > 0.6 ? '#D99A2B' : 'var(--leaf)'} /></div>
          <div><span className="label">kg CO₂e enabled</span><span className="num"><Count value={insights.co2_kg} decimals={1} /></span></div>
          <div><span className="label">Avg. turnaround</span><span className="num"><Count value={insights.avg_turnaround_h} decimals={1} suffix="h" /></span></div>
        </motion.div>

        <motion.div variants={rise} className="split" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)' }}>
          <div>
            <div className="row between wr" style={{ marginBottom: 8 }}>
              <h2 className="h2">Inbox</h2>
              <Tabs id="ptab" value={tab} onChange={setTab} options={[{ value: 'new', label: 'New' }, { value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} />
            </div>
            {rows.length === 0 && <Empty title="Inbox zero" body="New requests land here the moment a citizen sends them." />}
            <div className="list">
              <AnimatePresence initial={false}>
                {rows.map((r) => (
                  <motion.div key={r.id} layout="position" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0, backgroundColor: fresh === r.id ? ['#FFE3D6', 'rgba(0,0,0,0)'] : 'rgba(0,0,0,0)' }} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.5, ease, backgroundColor: { duration: 2.6 } }}>
                    <div className="list-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                      <Photo src={itemSrc(r)} className="thumb" alt="" w={160} sizes="56px" />
                      <div className="grow" style={{ minWidth: 200 }}>
                        <div className="row" style={{ gap: 8 }}><span className="title ellipsis" style={{ fontSize: 15 }}>{r.item_title}</span><Status status={r.status} />{r.as_courier ? <span className="tag leaf">Pickup job</span> : null}</div>
                        {r.as_courier ? <div className="small" style={{ fontWeight: 600 }}>Collect in {r.user_district} → deliver to {r.dest_name}</div> : null}
                        <div className="small muted">{r.materials ? <>Recycling pass · {r.materials.map((m) => meta?.categories?.[m]?.label).join(', ')}</> : <>{r.action} · {meta?.conditions?.[r.condition]?.label} · {r.est_weight_kg} kg</>} · {r.user_name} ({r.user_district})</div>
                        <div className="label" style={{ marginTop: 4 }}>{r.code} · {timeAgo(r.created_at)} · {r.mode === 'pickup' ? <><Truck size={11} style={{ verticalAlign: -1 }} /> {r.courier_name || 'courier'} {r.slot || ''}</> : <><MapPin size={11} style={{ verticalAlign: -1 }} /> drop-off</>}</div>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        {actionsFor(r).map(([s, label, I]) => <Button key={s} size="sm" variant={s === 'rejected' ? 'danger' : s === 'completed' || s === 'accepted' ? 'ink' : 'ghost'} icon={I} loading={busy === `${r.id}-${s}`} onClick={() => move(r, s)}>{label}</Button>)}
                        {r.status === 'completed' && !r.as_courier && <span className="tag leaf">{r.verified_kg != null && <><Scale size={11} /> {r.verified_kg} kg · </>}+{r.points_awarded} pts verified</span>}
                        {r.as_courier && r.status === 'requested' && <span className="tag">Waiting for {r.dest_name}</span>}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
          <div className="stack s3">
            <div className="card">
              <div className="section-title"><span className="h3">Next 7 days</span><span className="tag signal">~{forecast.next7} requests</span></div>
              <div style={{ height: 200 }}>
                <ResponsiveContainer>
                  <ComposedChart data={chart} margin={{ left: -26, right: 4, top: 6 }}>
                    <defs><linearGradient id="pa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#15140F" stopOpacity={0.14} /><stop offset="1" stopColor="#15140F" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid stroke="rgba(21,20,15,.07)" vertical={false} />
                    <XAxis dataKey="day" {...axis} interval={4} /><YAxis {...axis} allowDecimals={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area type="monotone" dataKey="actual" stroke="#15140F" strokeWidth={1.6} fill="url(#pa)" animationDuration={1300} />
                    <Line type="monotone" dataKey="forecast" stroke="#FF5A1F" strokeWidth={2.2} strokeDasharray="5 5" dot={{ r: 2.5, fill: '#FF5A1F' }} animationDuration={1600} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="label" style={{ marginTop: 6 }}>{forecast.method} · MAE {forecast.mae}/day</p>
            </div>
            <div className="card">
              <div className="section-title"><span className="h3">What arrives</span></div>
              <div style={{ height: 190 }}>
                <ResponsiveContainer>
                  <BarChart data={insights.byCategory.slice(0, 6)} layout="vertical" margin={{ left: 4, right: 10 }}>
                    <XAxis type="number" hide /><YAxis type="category" dataKey="label" {...axis} width={112} />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(21,20,15,.04)' }} />
                    <RBar dataKey="n" radius={[0, 6, 6, 0]} fill="#15140F" animationDuration={1200} barSize={12} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="row wr" style={{ gap: 5, marginTop: 8 }}>{insights.byDistrict.map((d) => <span key={d.district} className="tag">{d.district} · {d.n}</span>)}</div>
            </div>
            <Link to="/developers" className="card flat lift row" style={{ gap: 12 }}><span className="grow"><span className="title" style={{ display: 'block', fontSize: 15 }}>Connect your own systems</span><span className="small muted">REST API + API keys for your ERP or POS</span></span><span className="link small">API →</span></Link>
          </div>
        </motion.div>
      </Stagger>
      <VerifyPass open={!!verify} onClose={() => setVerify(null)} request={verify?.request} to={verify?.to} onDone={() => reload(true)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} partner={partner} categories={data.categories} onSaved={() => reload(true)} />
    </Page>
  );
}

function SettingsModal({ open, onClose, partner, categories, onSaved }) {
  const { toast } = useApp();
  const [cap, setCap] = useState(partner.capacity);
  const [acc, setAcc] = useState(new Set(partner.accepts));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api.patch('/partner/settings', { capacity: Number(cap), accepts: [...acc] }); toast({ kind: 'success', title: 'Published to the network' }); onSaved(); onClose(); } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose}>
      <div className="stack s2">
        <div className="h2">Capacity &amp; categories</div>
        <p className="small muted">Changes reach the matching engine in real time.</p>
        <div className="field"><label>Weekly capacity · <span className="mono-n">{cap}</span> open requests</label><input type="range" min="1" max="150" value={cap} onChange={(e) => setCap(e.target.value)} /></div>
        <div className="field"><label>Accepted categories</label>
          <div className="row wr" style={{ gap: 6 }}>{categories.map((c) => <button key={c.key} className={`tag btnlike ${acc.has(c.key) ? 'on' : ''}`} onClick={() => setAcc((s) => { const n = new Set(s); n.has(c.key) ? n.delete(c.key) : n.add(c.key); return n; })}>{c.label}</button>)}</div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Publish</Button></div>
      </div>
    </Modal>
  );
}
