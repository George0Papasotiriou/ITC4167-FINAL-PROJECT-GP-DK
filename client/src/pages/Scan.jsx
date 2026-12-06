import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Camera, Check, ChevronDown, PenLine, Recycle, ShieldCheck, Truck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { prepareImage } from '../lib/image.js';
import { classifyLocally, loadMobileNet } from '../lib/mobilenet.js';
import { celebrate } from '../lib/fx.js';
import { slots } from '../lib/util.js';
import { CATEGORY_PHOTOS } from '../../../shared/photos.js';
import { Button, ConditionCheck, Lines, Meter, Page, PassQR, Photo, Pills, Switch, conditionFromCheck, ease, itemSrc } from '../components/ui.jsx';

const STEPS = ['Capture', 'Identify', 'Decide', 'Done'];

export default function Scan() {
  const { meta, toast } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [photo, setPhoto] = useState(null);
  const [ai, setAi] = useState(null);
  const [form, setForm] = useState(null);
  const [item, setItem] = useState(null);
  const [done, setDone] = useState(null);

  useEffect(() => {
    const id = params.get('item');
    if (!id) return;
    api.get(`/items/${id}`).then((it) => {
      if (it.status !== 'draft') { toast({ kind: 'info', title: 'This item already has a plan', body: 'Follow it in My items.' }); navigate('/requests'); return; }
      setItem(it); setPhoto(it.image ? { dataUrl: it.image } : null); setStep(2);
    }).catch(() => toast({ kind: 'error', title: 'Item not found' }));
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (meta && !meta.ai.server) loadMobileNet().catch(() => {}); }, [meta]);

  const onPhoto = async (file) => {
    try {
      const p = await prepareImage(file);
      setPhoto(p); setStep(1); setAi({ status: 'running' }); setForm(null);
      const r = await identify(p, meta);
      const recyclable = meta.recyclables.includes(r.category) ? r.category : null;
      const cat = meta.scanCategories.includes(r.category) ? r.category : null;
      setAi({ status: 'done', ...r, recyclable, hint: r.condition || null });
      setForm({
        title: recyclable ? '' : r.item_name || '', category: cat || '', check: {},
        est_weight_kg: r.est_weight_kg ?? (cat ? meta.categories[cat].weight : 1), est_value_eur: r.est_value_eur ?? (cat ? meta.categories[cat].value : 0),
        repairable: r.repairable ?? (cat ? meta.categories[cat].repairability >= 0.5 : false), hazardous: r.hazardous ?? (cat ? meta.categories[cat].hazardous : false),
        material: r.material || '', notes: r.condition_notes || '',
      });
    } catch (e) { toast({ kind: 'error', title: 'Could not read that image', body: e.message }); setStep(0); }
  };
  const manual = () => { setPhoto(null); setAi({ status: 'done', source: 'manual' }); setForm({ title: '', category: '', check: {}, est_weight_kg: 1, est_value_eur: 0, repairable: false, hazardous: false, material: '', notes: '' }); setStep(1); };
  const reset = () => { setStep(0); setPhoto(null); setAi(null); setForm(null); setItem(null); setDone(null); };
  if (!meta) return null;

  return (
    <Page>
      <div className="page-head" style={{ marginBottom: 26 }}>
        <div>
          <div className="label">AI item scanner · bulky and higher-value items</div>
          <Lines className="h1" lines={['What gets a', <em key="e">second life</em>, 'today?']} />
        </div>
        <div className="row" style={{ gap: 18 }}>
          {STEPS.map((s, i) => (
            <span key={s} className="row" style={{ gap: 8, color: i <= step ? 'var(--ink)' : 'var(--ink-3)', transition: 'color .4s' }}>
              <span className="mono-n" style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: '50%', fontSize: 11, background: i < step ? 'var(--ink)' : 'transparent', color: i < step ? 'var(--paper-hi)' : 'inherit', boxShadow: i === step ? 'inset 0 0 0 1.5px var(--signal)' : i > step ? 'inset 0 0 0 1px var(--line-2)' : 'none' }}>{i < step ? <Check size={13} strokeWidth={3} /> : `0${i + 1}`}</span>
              <span className="small hide-m" style={{ fontWeight: 600 }}>{s}</span>
            </span>
          ))}
        </div>
      </div>
      {step === 0 && <Capture key="c" onPhoto={onPhoto} onManual={manual} meta={meta} />}
      {step === 1 && <Identify key="i" photo={photo} ai={ai} form={form} setForm={setForm} meta={meta} onBack={reset} onDone={(it) => { setItem(it); setStep(2); }} />}
      {step === 2 && item && <Decide key="r" item={item} photo={photo} meta={meta} onDone={(d) => { setDone(d); setStep(3); celebrate(); }} onEdit={() => {
        setForm({ title: item.title, category: item.category, check: item.condition_check || {}, est_weight_kg: item.est_weight_kg, est_value_eur: item.est_value_eur, repairable: item.repairable, hazardous: item.hazardous, material: item.material || '', notes: item.notes || '' });
        setAi({ status: 'done', source: item.ai_source, confidence: item.ai_confidence, editing: item.id, hint: item.condition_check ? null : item.condition });
        setStep(1);
      }} />}
      {step === 3 && done && <Done key="d" done={done} item={item} photo={photo} onAgain={reset} />}
    </Page>
  );
}

async function identify(p, meta) {
  if (meta.ai.server) {
    try { const r = await api.post('/ai/identify', { image: p.dataUrl }); return { ...r, labels: r.tags?.map((t) => ({ label: t })) }; } catch (e) { if (!e.body?.fallback) throw e; }
  }
  try { return await classifyLocally(p.canvas); } catch { return { source: 'manual', item_name: '', category: null, confidence: 0 }; }
}

const enter = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, ease } };

function Capture({ onPhoto, onManual, meta }) {
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const pick = (files) => { const f = files?.[0]; if (f && f.type.startsWith('image/')) onPhoto(f); };
  return (
    <motion.div className="split" {...enter}>
      <div className={`frame dashed ${drag ? 'drag' : ''}`} style={{ aspectRatio: '4/3', cursor: 'pointer' }} role="button" tabIndex={0}
        onClick={() => input.current?.click()} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files); }}>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}>
          <div className="stack s2" style={{ alignItems: 'center' }}>
            <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }} style={{ width: 84, height: 84, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper-hi)', display: 'grid', placeItems: 'center' }}><Camera size={32} /></motion.div>
            <div className="h2">Drop a photo here</div>
            <p className="muted small">or tap to use your camera · JPG, PNG, HEIC</p>
            <span className="btn ink">Choose a photo</span>
          </div>
        </div>
        <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files)} />
      </div>
      <div className="stack s2">
        <div className="card">
          <div className="label" style={{ marginBottom: 14 }}>What happens next</div>
          <div className="list">
            {[
              ['Private by design', 'Resized on your device; EXIF and GPS removed before upload.'],
              [meta.ai.server ? 'Gemini vision' : 'On-device AI', meta.ai.server ? 'Suggests what the item is: electronics, appliances, furniture, clothing, books and more.' : 'MobileNet runs in your browser. The photo never leaves your phone.'],
              ['You confirm the condition', 'Three quick questions set the condition. The AI only suggests; you decide.'],
            ].map(([t, b], i) => (
              <div key={t} className="list-row" style={{ alignItems: 'flex-start' }}>
                <span className="mono-n faint" style={{ width: 26 }}>0{i + 1}</span>
                <div className="grow"><div className="title" style={{ fontSize: 15 }}>{t}</div><p className="small muted">{b}</p></div>
              </div>
            ))}
          </div>
        </div>
        <Link to="/recycle" className="card lift" style={{ textAlign: 'left', display: 'flex', gap: 14, alignItems: 'center', background: 'var(--paper-hi)' }}>
          <Recycle size={20} />
          <div style={{ flex: 1 }}><div className="title">Bottles, cans, glass, paper or batteries?</div><p className="small muted">No photo needed. Get a drop-off pass; the centre weighs what you bring.</p></div>
          <ArrowRight size={18} />
        </Link>
        <button className="card lift" onClick={onManual} style={{ textAlign: 'left', display: 'flex', gap: 14, alignItems: 'center' }}>
          <PenLine size={20} />
          <div style={{ flex: 1 }}><div className="title">No photo? Describe it instead</div><p className="small muted">Pick a category and condition by hand.</p></div>
          <ArrowRight size={18} />
        </button>
      </div>
    </motion.div>
  );
}

const PHASES = ['Removing location metadata', 'Reading shape and material', 'Matching to 8 item categories'];

function Identify({ photo, ai, form, setForm, meta, onBack, onDone }) {
  const { toast } = useApp();
  const [phase, setPhase] = useState(0);
  const [busy, setBusy] = useState(false);
  const running = ai?.status === 'running';
  useEffect(() => { if (!running) return undefined; const id = setInterval(() => setPhase((p) => (p + 1) % PHASES.length), 1300); return () => clearInterval(id); }, [running]);
  const set = (k) => (v) => setForm((f) => {
    const next = { ...f, [k]: v?.target ? v.target.value : v };
    if (k === 'category' && meta.categories[v]) {
      const c = meta.categories[v];
      Object.assign(next, { est_weight_kg: c.weight, est_value_eur: c.value, repairable: c.repairability >= 0.5, hazardous: c.hazardous });
    }
    return next;
  });
  const submit = async () => {
    if (!form.category) return toast({ kind: 'warning', title: 'Pick a category first' });
    if ((form.title || '').trim().length < 2) return toast({ kind: 'warning', title: 'Give the item a short name' });
    if (!conditionFromCheck(form.check)) return toast({ kind: 'warning', title: 'Answer the three condition questions', body: 'Your answers set the condition, not the AI.' });
    setBusy(true);
    try {
      const { check, ...rest } = form;
      const body = { ...rest, condition_check: check, est_weight_kg: Number(form.est_weight_kg), est_value_eur: Number(form.est_value_eur), ai_source: ai.source, ai_confidence: ai.confidence, ai_labels: (ai.labels || []).map((l) => l.label), image: photo?.dataUrl };
      onDone(ai.editing ? await api.patch(`/items/${ai.editing}`, body) : await api.post('/items', body));
    } catch (e) { toast({ kind: 'error', title: 'Could not save', body: e.message }); } finally { setBusy(false); }
  };
  const preview = photo?.dataUrl || (form?.category ? CATEGORY_PHOTOS[form.category]?.[0] : null);

  return (
    <motion.div className="split" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.1fr)' }} {...enter}>
      <div className="stack">
        <div className="frame">
          {preview ? <Photo src={preview} alt="Your item" eager style={{ position: 'absolute', inset: 0 }} /> : <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }} className="serif faint"><span style={{ fontSize: 28 }}>Pick a category →</span></div>}
          <span className="corner c1" /><span className="corner c2" /><span className="corner c3" /><span className="corner c4" />
          {running && <motion.div className="scanline" animate={{ top: ['6%', '92%', '6%'] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} />}
          <div className="hud">
            {running ? <span className="tag"><span className="dot-live" /><motion.span key={phase} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{PHASES[phase]}…</motion.span></span>
              : ai?.source && <span className="tag">{ai.source === 'gemini' ? 'Gemini vision' : ai.source === 'claude' ? 'Claude vision (fallback)' : ai.source === 'mobilenet' ? 'On-device MobileNet' : 'Manual entry'}{ai.confidence ? ` · ${Math.round(ai.confidence * 100)}%` : ''}</span>}
            {photo?.bytes && !running && <span className="tag"><ShieldCheck size={12} /> {Math.round(photo.bytes / 1024)} KB · GPS removed</span>}
          </div>
        </div>
        {ai?.labels?.length > 0 && !running && (
          <div className="row wr" style={{ gap: 6 }}><span className="label" style={{ marginRight: 4 }}>The model saw</span>{ai.labels.slice(0, 5).map((l, i) => <motion.span key={l.label + i} className="tag" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>{l.label}{l.p != null ? ` ${l.p}%` : ''}</motion.span>)}</div>
        )}
      </div>

      <div className="card" style={{ padding: 26 }}>
        {running || !form ? (
          <div className="stack s2">
            <div className="h3">Reading your photo…</div>
            <p className="small muted">{meta.ai.server ? 'Asking the vision model.' : 'Running MobileNet on this device (the first time downloads ~14 MB).'}</p>
            {[48, 120, 50, 50].map((h, i) => <div key={i} className="skel" style={{ height: h }} />)}
          </div>
        ) : (
          <div className="stack s2">
            {ai.recyclable && (
              <div className="card" style={{ background: 'var(--paper-hi)', padding: 16 }}>
                <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                  <Recycle size={20} />
                  <div className="grow"><div className="title" style={{ fontSize: 15 }}>This looks like {meta.categories[ai.recyclable].label.toLowerCase()}</div><p className="small muted">Everyday recyclables need no photo. Get a drop-off pass; points follow the weight the centre records.</p></div>
                </div>
                <div className="row" style={{ marginTop: 12 }}><Link className="btn signal sm" to={`/recycle?materials=${ai.recyclable}`}>Get a drop-off pass <ArrowRight size={15} /></Link><span className="tiny faint">or pick the right item category below</span></div>
              </div>
            )}
            <div><div className="h3">{ai.source === 'manual' ? 'Describe your item' : 'Does this look right?'}</div><p className="small muted" style={{ marginTop: 6 }}>{ai.category === null && ai.source === 'mobilenet' ? 'The model wasn’t sure. Pick the closest category.' : 'Correct anything the AI got wrong.'}</p></div>
            <div className="field"><label htmlFor="it-name">Name</label><input id="it-name" className="input" value={form.title} onChange={set('title')} placeholder="e.g. Bluetooth speaker" /></div>
            <div className="field">
              <label>Category</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 8 }}>
                {meta.scanCategories.map((k) => [k, meta.categories[k]]).map(([k, c]) => (
                  <motion.button key={k} type="button" whileTap={{ scale: 0.95 }} onClick={() => set('category')(k)} style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', textAlign: 'left', boxShadow: form.category === k ? '0 0 0 2px var(--ink)' : '0 0 0 1px var(--line)', transition: 'box-shadow .25s' }}>
                    <Photo src={CATEGORY_PHOTOS[k][0]} ratio="1/1" alt="" w={240} sizes="100px" />
                    <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '18px 8px 7px', fontSize: 11.5, fontWeight: 600, lineHeight: 1.15, color: '#fff', background: 'linear-gradient(transparent, rgba(21,20,15,.78))' }}>{c.label}</span>
                    {form.category === k && <motion.span layoutId="cat-check" style={{ position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, background: 'var(--signal)', color: '#fff', display: 'grid', placeItems: 'center' }}><Check size={12} strokeWidth={3.5} /></motion.span>}
                  </motion.button>
                ))}
              </div>
            </div>
            <div className="hair" />
            <div><div className="label">Condition check</div><p className="tiny faint" style={{ marginTop: 4 }}>A photo can't tell if it works. Your answers set the condition.</p></div>
            <ConditionCheck value={form.check} onChange={set('check')} hint={ai.hint} conditions={meta.conditions} />
            <div className="grid g2" style={{ gap: 12 }}>
              <div className="field"><label htmlFor="it-kg">Weight (kg)</label><input id="it-kg" type="number" step="0.05" min="0" className="input mono-n" value={form.est_weight_kg} onChange={set('est_weight_kg')} /></div>
              <div className="field"><label htmlFor="it-eur">Value (€)</label><input id="it-eur" type="number" step="1" min="0" className="input mono-n" value={form.est_value_eur} onChange={set('est_value_eur')} /></div>
            </div>
            <div className="row wr" style={{ gap: 24 }}>
              <label className="row small" style={{ gap: 10 }}><Switch on={!!form.repairable} onChange={set('repairable')} label="Repairable" /> Could be repaired</label>
              <label className="row small" style={{ gap: 10 }}><Switch on={!!form.hazardous} onChange={set('hazardous')} label="Hazardous" /> Hazardous</label>
            </div>
            <div className="hair" />
            <div className="row between">
              <Button variant="ghost" icon={ArrowLeft} onClick={onBack}>Retake</Button>
              <Button variant="signal" size="lg" loading={busy} onClick={submit} arrow>Find its next life</Button>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function Decide({ item, photo, meta, onDone, onEdit }) {
  const rec = item.recommendation;
  const [sel, setSel] = useState(rec.best);
  const [open, setOpen] = useState(null);
  const opt = rec.options.find((o) => o.action === sel) || rec.options[0];
  const cat = meta.categories[item.category];
  return (
    <motion.div className="stack s3" {...enter}>
      <div className="passport decide-head" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 220px) 1fr', minHeight: 160 }}>
        <Photo src={photo?.dataUrl || itemSrc(item)} alt={item.title} eager style={{ height: '100%', minHeight: 160 }} />
        <div style={{ padding: '20px 24px' }} className="stack">
          <div className="row between wr"><span className="label">Material passport · {cat.label} · {meta.conditions[item.condition].label} · {item.est_weight_kg} kg</span><button className="link small" onClick={onEdit}><PenLine size={14} /> Edit</button></div>
          <div className="h2">{item.title}</div>
          <p className="muted">{rec.summary}</p>
        </div>
      </div>

      <div className="split">
        <div>
          <div className="section-title"><h3 className="h3">Ranked next lives</h3><span className="label">EU waste hierarchy</span></div>
          <div className="stack s0">
            {rec.options.map((o, i) => (
              <motion.div key={o.action} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + i * 0.07, duration: 0.6, ease }}>
                <button className={`opt ${sel === o.action ? 'on' : ''}`} onClick={() => setSel(o.action)}>
                  <span className="rank">{i + 1}</span>
                  <div className="stack" style={{ gap: 8, minWidth: 0 }}>
                    <div className="row between wr"><span className="title" style={{ fontSize: 17 }}>{o.verb}</span><span className="mono-n" style={{ fontSize: 15 }}>{Math.round(o.score * 100)}<span className="faint">/100</span></span></div>
                    <Meter value={o.score} color={sel === o.action ? 'var(--signal)' : undefined} delay={0.2 + i * 0.06} />
                    <p className="small muted">{o.reason}</p>
                    <div className="row wr" style={{ gap: 6 }}>
                      {i === 0 && <span className="tag signal">Best match</span>}
                      <span className="tag">+{o.points} pts</span>
                      <span className="tag leaf">{o.co2_kg} kg CO₂e</span>
                      <span className="tag hide-m">{o.hierarchy}</span>
                      <span role="button" tabIndex={0} className="tag btnlike" onClick={(e) => { e.stopPropagation(); setOpen(open === o.action ? null : o.action); }}>Why <ChevronDown size={12} style={{ transform: open === o.action ? 'rotate(180deg)' : 'none', transition: 'transform .3s' }} /></span>
                    </div>
                    <AnimatePresence initial={false}>
                      {open === o.action && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.45, ease }} style={{ overflow: 'hidden' }}>
                          <div className="stack" style={{ gap: 8, paddingTop: 8 }}>
                            {Object.entries(o.factors).map(([k, v], j) => (
                              <div key={k} className="factor"><span>{k === 'local' ? 'Local capacity' : k === 'value' ? 'Value fit' : k[0].toUpperCase() + k.slice(1)} <span className="faint">×{rec.weights[k]}</span></span><Meter value={v} delay={j * 0.05} /><span className="mono-n">{Math.round(v * 100)}</span></div>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </button>
              </motion.div>
            ))}
          </div>
        </div>
        <div style={{ position: 'sticky', top: 92 }}>
          <motion.div key={opt.action} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
            {opt.channel === 'marketplace' || (opt.action === 'sell' && opt.channel !== 'partner') ? <ListingPanel item={item} opt={opt} onDone={onDone} /> : <RequestPanel item={item} opt={opt} onDone={onDone} />}
          </motion.div>
        </div>
      </div>
      <style>{'@media (max-width: 640px){ .decide-head{ grid-template-columns: 1fr !important } }'}</style>
    </motion.div>
  );
}

function RequestPanel({ item, opt, onDone }) {
  const { toast } = useApp();
  const [partner, setPartner] = useState(opt.partners[0]?.id);
  const pickupOk = item.recommendation?.pickup_available !== false;
  const [mode, setMode] = useState('dropoff');
  const [slot, setSlot] = useState(slots()[0]);
  const [busy, setBusy] = useState(false);
  const [sellMode, setSellMode] = useState('store');
  useEffect(() => { setPartner(opt.partners[0]?.id); }, [opt]);
  if (opt.action === 'sell' && sellMode === 'market') return <ListingPanel item={item} opt={opt} onDone={onDone} onSwitch={() => setSellMode('store')} />;
  if (!opt.partners.length) return <div className="card"><div className="h3">No partner available</div><p className="small muted" style={{ marginTop: 6 }}>Nobody nearby can take this right now. Try another option.</p></div>;
  const submit = async () => {
    setBusy(true);
    try { onDone({ type: 'request', request: await api.post('/requests', { item_id: item.id, action: opt.action, partner_id: partner, mode, slot: mode === 'pickup' ? slot : null }), opt }); } catch (e) { toast({ kind: 'error', title: 'Request failed', body: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ padding: 24 }}>
      <div className="label">Your choice</div>
      <div className="h3" style={{ margin: '6px 0 16px' }}>{opt.verb}</div>
      {opt.action === 'sell' && <div style={{ marginBottom: 14 }}><Pills id="sellmode" value={sellMode} onChange={setSellMode} options={[{ value: 'store', label: 'Sell to a store' }, { value: 'market', label: 'List it myself' }]} /></div>}
      <div className="stack" style={{ gap: 8 }}>
        {opt.partners.map((p, i) => (
          <motion.button key={p.id} className={`pick ${partner === p.id ? 'on' : ''}`} onClick={() => setPartner(p.id)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, ease }}>
            <Photo src={p.photo} ratio="1/1" alt="" w={160} sizes="60px" style={{ borderRadius: 10 }} />
            <div style={{ minWidth: 0 }}>
              <div className="title ellipsis" style={{ fontSize: 14.5 }}>{p.name}</div>
              <div className="tiny faint">{p.district} · {p.distance_km} km · ★ {p.rating} · {p.capacity - p.load} free</div>
            </div>
            <span className="mono-n small">{Math.round(p.matchScore * 100)}%</span>
          </motion.button>
        ))}
      </div>
      {opt.partners[0]?.far && <p className="tiny" style={{ marginTop: 10, color: '#7A5410' }}>Nothing within 40 km yet. These are the closest partners in the network.</p>}
      <div className="perf" style={{ margin: '22px -24px' }} />
      <div className="field"><label>Getting it there</label>
        {pickupOk ? <Pills id="mode" value={mode} onChange={setMode} options={[{ value: 'dropoff', label: 'I’ll drop it off' }, { value: 'pickup', label: 'Courier pickup' }]} />
          : <p className="small muted">Drop-off only. No collection courier covers your area yet.</p>}
      </div>
      <AnimatePresence initial={false}>
        {mode === 'pickup' && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} style={{ overflow: 'hidden' }}>
            <div className="field" style={{ marginTop: 14 }}><label><Truck size={12} style={{ verticalAlign: -1 }} /> Pickup window</label><select className="select" value={slot} onChange={(e) => setSlot(e.target.value)}>{slots().map((s) => <option key={s}>{s}</option>)}</select></div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="row between" style={{ marginTop: 22 }}>
        <div><div className="num" style={{ fontSize: 40 }}>+{opt.points}</div><div className="tiny faint">{opt.action === 'recycle' ? 'estimated; final points follow the weight the centre records' : 'estimated; credited when the partner scans your pass'}</div></div>
        <Button variant="signal" size="lg" loading={busy} onClick={submit} arrow>Confirm</Button>
      </div>
    </div>
  );
}

function ListingPanel({ item, opt, onDone, onSwitch }) {
  const { toast } = useApp();
  const [kind, setKind] = useState(opt.action === 'sell' ? 'sale' : 'free');
  const [price, setPrice] = useState(Math.max(1, Math.round(item.est_value_eur || 10)));
  const [desc, setDesc] = useState(item.notes || '');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { onDone({ type: 'listing', listing: await api.post('/listings', { item_id: item.id, kind, price_eur: price, description: desc }), opt }); } catch (e) { toast({ kind: 'error', title: 'Could not publish', body: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ padding: 24 }}>
      <div className="label">Marketplace listing</div>
      <div className="h3" style={{ margin: '6px 0 6px' }}>Pass it to a neighbour</div>
      <p className="small muted" style={{ marginBottom: 16 }}>Payment is held in escrow. At the hand-over the buyer shows you a code; entering it releases payment and points.</p>
      {onSwitch && <button className="link small" style={{ marginBottom: 12 }} onClick={onSwitch}><ArrowLeft size={13} /> Sell to a store instead</button>}
      <div className="stack s2">
        <Pills id="kind" value={kind} onChange={setKind} options={[{ value: 'sale', label: 'Sell' }, { value: 'free', label: 'Give away' }, { value: 'swap', label: 'Swap' }]} />
        {kind === 'sale' && <div className="field"><label htmlFor="ls-price">Price € · AI estimate €{Math.round(item.est_value_eur)}</label><input id="ls-price" type="number" min="1" className="input mono-n" value={price} onChange={(e) => setPrice(e.target.value)} /></div>}
        <div className="field"><label htmlFor="ls-desc">Description</label><textarea id="ls-desc" className="textarea" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Condition, size, pickup area…" /></div>
      </div>
      <div className="row between" style={{ marginTop: 22 }}>
        <div><div className="num" style={{ fontSize: 40 }}>+{opt.points}</div><div className="tiny faint">when the buyer gives you their hand-over code</div></div>
        <Button variant="signal" size="lg" loading={busy} onClick={submit} arrow>Publish</Button>
      </div>
    </div>
  );
}

function Done({ done, item, photo, onAgain }) {
  const navigate = useNavigate();
  const isReq = done.type === 'request';
  const code = isReq ? done.request.code : `L-${done.listing.id}`;
  return (
    <motion.div {...enter} style={{ maxWidth: 520, margin: '10px auto 0' }}>
      <div className="passport" style={{ padding: 14, position: 'relative' }}>
        <span className="hole" />
        <Photo src={photo?.dataUrl || itemSrc(item)} ratio="16/10" alt="" eager style={{ borderRadius: 12 }} />
        <div style={{ padding: '18px 8px 8px' }} className="stack">
          <div className="row between"><span className="label">Material passport</span><span className="mono-n small">{code}</span></div>
          <div className="h2">{isReq ? 'On its way to a second life.' : 'Listed for your neighbours.'}</div>
          <p className="muted small">{isReq ? <><strong>{done.request.partner_name}</strong> was notified in real time. You’ll hear from us at every step.</> : 'We’ll let you know the moment someone reserves it.'}</p>
          <div className="perf" style={{ margin: '12px -22px' }} />
          <div className="row wr" style={{ gap: 6 }}>
            <span className="tag">~{done.opt.points} pts after verification</span>
            <span className="tag leaf">{done.opt.co2_kg} kg CO₂e</span>
            {isReq && done.request.mode === 'pickup' && <span className="tag"><Truck size={12} /> {done.request.slot}</span>}
          </div>
          {isReq && done.request.handover_code && (
            <div style={{ marginTop: 16 }}>
              <PassQR code={done.request.handover_code} size={168} caption={done.request.mode === 'pickup' ? 'Show this to the courier at your door. Points are added only after the pass is scanned.' : `Show this at ${done.request.partner_name}. Points are added only after they scan it.`} />
            </div>
          )}
        </div>
        <motion.div className="stamp" style={{ position: 'absolute', right: 18, top: 18, color: 'var(--signal)' }} initial={{ opacity: 0, scale: 2, rotate: -40 }} animate={{ opacity: 1, scale: 1, rotate: -14 }} transition={{ type: 'spring', stiffness: 240, damping: 14, delay: 0.4 }}>
          <span>Sent<b>{isReq ? done.opt.label : 'Listed'}</b>{new Date().getFullYear()}</span>
        </motion.div>
      </div>
      <div className="row wr" style={{ justifyContent: 'center', marginTop: 22 }}>
        {isReq ? <Button onClick={() => navigate(`/requests/${done.request.id}`)} arrow>Track it live</Button> : <Button onClick={() => navigate('/marketplace?mine=1')} arrow>View my listings</Button>}
        <Button variant="ghost" onClick={onAgain}>Scan another</Button>
      </div>
      <p className="small faint" style={{ textAlign: 'center', marginTop: 16 }}><Link to="/impact" className="link">See your impact</Link></p>
    </motion.div>
  );
}
