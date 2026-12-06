import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, MapPin, Recycle as RecycleIcon, Scale, ScanLine, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { celebrate } from '../lib/fx.js';
import { CATEGORY_PHOTOS } from '../../../shared/photos.js';
import { Button, Page, PageHead, PassQR, Photo, ease } from '../components/ui.jsx';

/**
 * Everyday recyclables (bottles, cans, glass, paper, batteries) skip the AI photo flow:
 * the citizen picks materials and a centre, gets a QR drop-off pass, and the centre's
 * recorded weight sets the points.
 */
export default function Recycle() {
  const { meta, toast } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [materials, setMaterials] = useState(() => (params.get('materials') || '').split(',').filter(Boolean));
  const [centres, setCentres] = useState(null);
  const [centre, setCentre] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pass, setPass] = useState(null);

  useEffect(() => {
    if (!materials.length) { setCentres(null); setCentre(null); return; }
    let live = true;
    api.get(`/recycle/centres?materials=${materials.join(',')}`).then((list) => { if (!live) return; setCentres(list); setCentre((c) => (list.some((x) => x.id === c) ? c : list[0]?.id ?? null)); }).catch(() => setCentres([]));
    return () => { live = false; };
  }, [materials.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!meta) return null;
  const toggle = (m) => setMaterials((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]));
  const create = async () => {
    setBusy(true);
    try { setPass(await api.post('/recycle/pass', { materials, partner_id: centre })); celebrate(); } catch (e) {
      if (e.body?.request_id) { toast({ kind: 'info', title: 'You already have a pass for this centre', body: 'Opening it now.' }); navigate(`/requests/${e.body.request_id}`); } else toast({ kind: 'error', title: 'Could not create the pass', body: e.message });
    } finally { setBusy(false); }
  };

  if (pass) {
    return (
      <Page>
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }} style={{ maxWidth: 480, margin: '10px auto 0' }}>
          <div className="passport" style={{ padding: 24, position: 'relative' }}>
            <span className="hole" />
            <div className="row between"><span className="label">Recycling drop-off pass</span><span className="mono-n small">{pass.code}</span></div>
            <div className="h2" style={{ margin: '8px 0 4px' }}>Show this at the counter.</div>
            <p className="small muted">{pass.partner_name} scans it, weighs what you bring and your points follow that weight.</p>
            <div className="perf" style={{ margin: '18px -24px' }} />
            <PassQR code={pass.handover_code} size={200} caption={`Valid for ${meta.rules.passValidDays} days · single use · only you can see this code`} />
            <div className="row wr" style={{ gap: 6, justifyContent: 'center', marginTop: 14 }}>
              {pass.materials.map((m) => <span key={m} className="tag">{meta.categories[m].label}</span>)}
            </div>
          </div>
          <div className="row wr" style={{ justifyContent: 'center', marginTop: 22 }}>
            <Button onClick={() => navigate(`/requests/${pass.id}`)} arrow>Track this pass</Button>
            <Button variant="ghost" onClick={() => { setPass(null); setMaterials([]); }}>New pass</Button>
          </div>
        </motion.div>
      </Page>
    );
  }

  return (
    <Page>
      <PageHead label="Recycling drop-off pass" title={['Bottles, cans, paper?', <em key="e">No photo needed.</em>]} lead="Pick what you're bringing and where. The centre scans your pass and records the weight; points are added only for what they actually receive.">
        <Link to="/scan" className="btn ghost"><ScanLine size={17} /> Scanning a bulky item instead?</Link>
      </PageHead>

      <div className="split">
        <div className="stack s2">
          <div className="label">1 · What are you bringing?</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
            {meta.recyclables.map((m) => {
              const on = materials.includes(m);
              return (
                <motion.button key={m} type="button" whileTap={{ scale: 0.96 }} onClick={() => toggle(m)} aria-pressed={on} style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', textAlign: 'left', boxShadow: on ? '0 0 0 2.5px var(--ink)' : '0 0 0 1px var(--line)', transition: 'box-shadow .25s' }}>
                  <Photo src={CATEGORY_PHOTOS[m][0]} ratio="4/3" alt="" w={300} sizes="140px" />
                  <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '20px 10px 8px', fontSize: 13, fontWeight: 600, color: '#fff', background: 'linear-gradient(transparent, rgba(21,20,15,.8))' }}>{meta.categories[m].label}</span>
                  {on && <span style={{ position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, background: 'var(--signal)', color: '#fff', display: 'grid', placeItems: 'center' }}><Check size={13} strokeWidth={3.5} /></span>}
                </motion.button>
              );
            })}
          </div>
          <div className="card" style={{ padding: 18 }}>
            <div className="list">
              {[
                [ShieldCheck, 'Verified, not self-reported', 'Points are written only when the centre scans your single-use pass.'],
                [Scale, 'Weighed at the counter', `Points follow the recorded weight (up to ${meta.rules.maxRecyclableKg.glass} kg of glass per visit).`],
                [RecycleIcon, 'Fair for everyone', `A daily cap of ${meta.rules.dailyPointsCap} points stops anyone farming the leaderboard.`],
              ].map(([I, t, b]) => (
                <div key={t} className="list-row" style={{ alignItems: 'flex-start' }}>
                  <I size={18} style={{ marginTop: 2 }} />
                  <div className="grow"><div className="title" style={{ fontSize: 14.5 }}>{t}</div><p className="small muted">{b}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: 24, position: 'sticky', top: 92 }}>
          <div className="label">2 · Where will you drop it?</div>
          {!materials.length ? <p className="small muted" style={{ marginTop: 10 }}>Pick at least one material to see centres that take all of it.</p>
            : !centres ? <div className="stack" style={{ marginTop: 12 }}>{[0, 1, 2].map((i) => <div key={i} className="skel" style={{ height: 58 }} />)}</div>
            : !centres.length ? <p className="small muted" style={{ marginTop: 10 }}>No pilot centre takes all of these together. Try fewer materials.</p>
            : (
              <div className="stack" style={{ gap: 8, marginTop: 12 }}>
                {centres.map((p, i) => (
                  <motion.button key={p.id} className={`pick ${centre === p.id ? 'on' : ''}`} onClick={() => setCentre(p.id)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, ease }} style={{ gridTemplateColumns: 'auto 1fr auto' }}>
                    <MapPin size={18} />
                    <div style={{ minWidth: 0, textAlign: 'left' }}>
                      <div className="title ellipsis" style={{ fontSize: 14.5 }}>{p.name}</div>
                      <div className="tiny faint">{p.district} · {p.distance_km} km · {p.hours}</div>
                    </div>
                    {centre === p.id && <Check size={16} />}
                  </motion.button>
                ))}
              </div>
            )}
          <div className="perf" style={{ margin: '22px -24px' }} />
          <Button variant="signal" size="lg" block loading={busy} disabled={!materials.length || !centre} onClick={create} arrow>Get my drop-off pass</Button>
          <p className="tiny faint" style={{ marginTop: 10, textAlign: 'center' }}>Pilot: Municipality of Athens recycling centres only.</p>
        </div>
      </div>
    </Page>
  );
}
