import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Check, Clock, MapPin, Phone, Scale, ShieldCheck, Truck, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, useFetch, useLive } from '../lib/store.jsx';
import { timeAgo } from '../lib/util.js';
import { Button, Page, PassQR, Photo, SkeletonPage, Status, ease, itemSrc } from '../components/ui.jsx';

const FLOW = { dropoff: ['requested', 'accepted', 'completed'], pickup: ['requested', 'accepted', 'scheduled', 'in_transit', 'completed'] };
const COPY = { requested: 'Sent to the partner', accepted: 'Accepted', scheduled: 'Collection scheduled', in_transit: 'Courier on the way', completed: 'Second life confirmed', rejected: 'Declined by partner', cancelled: 'Cancelled' };
const METHOD = { qr_dropoff: 'QR pass scanned at drop-off', qr_pickup: 'QR pass scanned by the courier', qr_weighed: 'QR pass scanned and weighed' };
const STAMP = { donate: 'Donated', repair: 'Repaired', recycle: 'Recycled', sell: 'Sold', reuse: 'Reused' };

export default function RequestDetail() {
  const { id } = useParams();
  const { toast } = useApp();
  const { data: r, loading, reload } = useFetch(`/requests/${id}`);
  const [busy, setBusy] = useState(false);
  useLive(['request'], (_t, d) => { if (String(d.id) === String(id)) reload(true); });
  if (loading && !r) return <SkeletonPage />;
  if (!r) return <Page><p>Request not found.</p></Page>;
  const flow = FLOW[r.mode] || FLOW.dropoff;
  const reached = new Map(r.events.map((e) => [e.status, e]));
  const bad = ['rejected', 'cancelled'].includes(r.status);
  const steps = bad ? [flow[0], r.status] : r.status === 'completed' ? flow.filter((s) => reached.has(s)) : flow;
  const cur = steps.indexOf(r.status);
  const cancel = async () => {
    setBusy(true);
    try { await api.post(`/requests/${r.id}/cancel`); toast({ title: 'Request cancelled' }); reload(true); } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };
  const open = ['requested', 'accepted', 'scheduled', 'in_transit'].includes(r.status);
  const showPass = open && r.handover_code && !(r.mode === 'pickup' && r.verified_at);
  const expired = r.expires_at && new Date(r.expires_at.replace(' ', 'T') + 'Z') < new Date();
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${r.partner_lat},${r.partner_lng}`;

  return (
    <Page>
      <Link to="/requests" className="row small muted" style={{ margin: '6px 0 22px', gap: 6 }}><ArrowLeft size={16} /> All items</Link>
      <div className="split" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 30 }}>
        <motion.div className="passport" style={{ padding: 14 }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}>
          <span className="hole" />
          <div style={{ position: 'relative' }}>
            <Photo src={itemSrc(r)} ratio="4/3" alt={r.item_title} eager style={{ borderRadius: 12 }} />
            {r.status === 'completed' && (
              <motion.div className="stamp" style={{ position: 'absolute', right: 16, bottom: -30, color: 'var(--leaf)' }} initial={{ opacity: 0, scale: 2.2, rotate: -40 }} animate={{ opacity: 1, scale: 1, rotate: -12 }} transition={{ type: 'spring', stiffness: 220, damping: 13, delay: 0.5 }}>
                <span>Verified<b>{STAMP[r.action]}</b>{(r.completed_at || '').slice(0, 4)}</span>
              </motion.div>
            )}
          </div>
          <div style={{ padding: '20px 8px 8px' }} className="stack">
            <div className="row between"><span className="label">Material passport</span><span className="mono-n small">{r.code}</span></div>
            <h1 className="h2">{r.item_title}</h1>
            <div className="row wr" style={{ gap: 6 }}><Status status={r.status} /><span className="tag">{r.action}</span><span className="tag">{r.mode === 'pickup' ? `Pickup · ${r.slot || 'tbc'}` : 'Drop-off'}</span></div>
            <div className="perf" style={{ margin: '14px -22px' }} />
            <div className="grid g2" style={{ gap: 10 }}>
              <div className="stack s0"><span className="label">{r.status === 'completed' ? 'Points earned' : 'Estimated'}</span><span className="num" style={{ fontSize: 46 }}>{r.status !== 'completed' && r.materials ? '—' : `+${r.points_awarded}`}</span></div>
              <div className="stack s0"><span className="label">CO₂e avoided</span><span className="num" style={{ fontSize: 46 }}>{r.co2_kg}<span className="serif" style={{ fontSize: 22 }}> kg</span></span></div>
            </div>
            {r.status !== 'completed' && !bad && <p className="tiny faint">{r.materials ? 'Points follow the weight the centre records when it scans your pass.' : 'Points are credited only when the partner scans your pass.'}</p>}
            {bad && r.item_status === 'draft' && (
              <div className="stack" style={{ gap: 8, marginTop: 6 }}>
                <p className="small muted">{r.status === 'rejected' ? 'This partner couldn’t take it. Your item is still waiting for its next life.' : 'You cancelled this request. The item is waiting for a new plan.'}</p>
                <Link to={`/scan?item=${r.item_id}`} className="btn signal sm" style={{ alignSelf: 'flex-start' }}>Choose another next life</Link>
              </div>
            )}
          </div>
        </motion.div>

        <div className="stack s3">
          {showPass && (
            <div className="card" style={{ padding: 22 }}>
              <div className="row between wr" style={{ marginBottom: 14 }}><div><div className="label">{r.materials ? 'Recycling drop-off pass' : r.mode === 'pickup' ? 'Show this to the courier' : 'Your hand-over pass'}</div><div className="small muted" style={{ marginTop: 4 }}>{r.mode === 'pickup' ? 'The courier scans it at your door.' : `${r.partner_name} scans it at the counter.`}</div></div><ShieldCheck size={22} /></div>
              {expired ? <p className="small" style={{ color: '#7A5410' }}>This pass has expired. Cancel it and create a new one.</p>
                : <PassQR code={r.handover_code} size={180} caption={`Single use · only you can see this code${r.expires_at ? ` · valid until ${new Date(r.expires_at.replace(' ', 'T') + 'Z').toLocaleDateString()}` : ''}`} />}
            </div>
          )}
          {r.verified_at && (
            <div className="card" style={{ padding: 20 }}>
              <div className="label row" style={{ gap: 6 }}><ShieldCheck size={14} /> Verified hand-over</div>
              <div className="stack small" style={{ gap: 6, marginTop: 10 }}>
                <span>{METHOD[r.verify_method] || 'Confirmed by the partner'}{r.verified_by ? ` · ${r.verified_by}` : ''}</span>
                {r.verified_kg != null && <span className="row" style={{ gap: 6 }}><Scale size={14} /> {r.verified_kg} kg recorded</span>}
                <span className="faint">{timeAgo(r.verified_at)}</span>
              </div>
            </div>
          )}
          <div>
            <div className="section-title"><h2 className="h2">Journey</h2><span className="label row" style={{ gap: 6 }}><span className="dot-live" /> Live</span></div>
            <div className="journey">
              {steps.map((s, i) => {
                const ev = reached.get(s);
                const done = !!ev && (i < cur || s === r.status);
                const now = s === r.status && !['completed', 'rejected', 'cancelled'].includes(s);
                const isBad = ['rejected', 'cancelled'].includes(s);
                return (
                  <motion.div key={s} className="j-step" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.1, duration: 0.6, ease }}>
                    {i < steps.length - 1 && <div className="line"><motion.div initial={{ height: 0 }} animate={{ height: i < cur ? '100%' : '0%' }} transition={{ duration: 0.9, delay: 0.3 + i * 0.15, ease }} /></div>}
                    <motion.div className={`j-node ${isBad ? 'bad' : done && !now ? 'done' : now ? 'now' : ''}`} animate={now ? { scale: [1, 1.08, 1] } : {}} transition={{ duration: 2, repeat: Infinity }}>
                      {isBad ? <X size={16} /> : done && !now ? <Check size={16} strokeWidth={3} /> : s === 'in_transit' ? <Truck size={15} /> : <Clock size={15} />}
                    </motion.div>
                    <div style={{ paddingTop: 6 }}>
                      <div className="title" style={{ fontSize: 15, color: ev ? 'var(--ink)' : 'var(--ink-3)' }}>{COPY[s]}</div>
                      <div className="small faint">{ev ? `${ev.actor || ''}${ev.actor ? ' · ' : ''}${timeAgo(ev.at)}${ev.note ? ` · ${ev.note}` : ''}` : 'Pending'}</div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
          <div className="card">
            <div className="label">Handled by</div>
            <div className="h3" style={{ margin: '6px 0 12px' }}>{r.partner_name}</div>
            <div className="stack small muted" style={{ gap: 6 }}>
              <span className="row" style={{ gap: 8 }}><MapPin size={15} /> {r.partner_address}</span>
              {r.partner_phone && <span className="row" style={{ gap: 8 }}><Phone size={15} /> {r.partner_phone}</span>}
              {r.courier_name && <span className="row" style={{ gap: 8 }}><Truck size={15} /> Collected by {r.courier_name}</span>}
            </div>
            <div className="row wr" style={{ marginTop: 18 }}>
              <a href={mapsUrl} target="_blank" rel="noreferrer" className="btn ghost sm">Directions</a>
              <Link to={`/map?partner=${r.partner_id}`} className="btn ghost sm">On the map</Link>
              {['requested', 'accepted', 'scheduled'].includes(r.status) && <Button variant="danger" size="sm" loading={busy} onClick={cancel}>Cancel request</Button>}
            </div>
          </div>
        </div>
      </div>
    </Page>
  );
}
