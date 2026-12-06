import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Scale, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Button, Modal } from './ui.jsx';

const clean = (v) => String(v || '').toUpperCase().replace(/^RH:/, '').replace(/[^A-Z0-9]/g, '').slice(0, 6);

/**
 * Partner-side verification: scan the citizen's QR pass with the camera (BarcodeDetector) or type its
 * 6-character code, then record the weight received where it matters. Points are only written here.
 *  - start from a row: `request` + `to` are known; the code may not be needed (pickup already collected)
 *  - start from "Verify a pass": the code is looked up first and tells us the request and the next step
 */
export default function VerifyPass({ open, onClose, request, to, onDone }) {
  const { meta, toast } = useApp();
  const [code, setCode] = useState('');
  const [found, setFound] = useState(null); // { request, role, next, needs_weight, expired }
  const [weights, setWeights] = useState({});
  const [kg, setKg] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const video = useRef(null);
  const stream = useRef(null);

  useEffect(() => { if (open) { setCode(''); setFound(null); setWeights({}); setKg(''); } else stop(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stop(), []);

  const r = found?.request || request;
  const next = found?.next || to;
  const needsCode = !request || next === 'in_transit' || (r?.mode === 'dropoff' && !r?.verified_at);
  const isPass = !!r?.materials;
  const needsKg = next === 'completed' && !isPass && r?.action === 'recycle';
  const optionalKg = next === 'completed' && !isPass && !needsKg;
  const ready = r && (!needsCode || clean(code).length === 6) && (!isPass || next !== 'completed' || Object.values(weights).some((w) => Number(w) > 0)) && (!needsKg || Number(kg) > 0);

  function stop() { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setScanning(false); }
  const scan = async () => {
    if (!('BarcodeDetector' in window)) return toast({ kind: 'info', title: 'Camera scanning is not supported in this browser', body: 'Type the 6-character code under the QR instead.' });
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      setScanning(true);
      requestAnimationFrame(async () => {
        if (!video.current) return;
        video.current.srcObject = stream.current;
        await video.current.play().catch(() => {});
        const tick = async () => {
          if (!stream.current) return;
          try {
            const [hit] = await detector.detect(video.current);
            if (hit?.rawValue) { stop(); const c = clean(hit.rawValue); setCode(c); if (!request) lookup(c); return; }
          } catch { /* keep trying */ }
          setTimeout(tick, 250);
        };
        tick();
      });
    } catch (e) { stop(); toast({ kind: 'error', title: 'Could not open the camera', body: e.message }); }
  };

  const lookup = async (c = code) => {
    if (clean(c).length !== 6) return;
    setBusy(true);
    try { const f = await api.get(`/partner/passes/${clean(c)}`); setFound(f); if (f.expired) toast({ kind: 'warning', title: 'This pass has expired' }); } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };

  const submit = async () => {
    setBusy(true);
    const body = { code: needsCode ? clean(code) : undefined };
    if (isPass && next === 'completed') body.weights = Object.fromEntries(r.materials.map((m) => [m, Number(weights[m]) || 0]));
    if ((needsKg || optionalKg) && kg !== '') body.weight_kg = Number(kg);
    try {
      const out = found ? await api.post(`/partner/passes/${clean(code)}/confirm`, body) : await api.post(`/partner/requests/${r.id}/status`, { status: next, ...body });
      toast({ kind: 'success', title: next === 'completed' ? `Verified · +${out.points_awarded} pts to the citizen` : 'Collection verified', body: out.verified_kg ? `${out.verified_kg} kg recorded` : undefined });
      onDone?.(out); onClose();
    } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={() => { stop(); onClose(); }}>
      <div className="stack s2">
        <div className="row" style={{ gap: 10 }}><ShieldCheck size={22} /><div className="h2">{next === 'in_transit' ? 'Verify the collection' : 'Verify the hand-over'}</div></div>
        <p className="small muted">Points are credited only after this step. Scan the citizen's QR pass or type the code under it.</p>

        {needsCode && (
          <div className="stack" style={{ gap: 10 }}>
            {scanning && <video ref={video} muted playsInline style={{ width: '100%', borderRadius: 14, background: '#000', aspectRatio: '4/3', objectFit: 'cover' }} />}
            <div className="row" style={{ gap: 8 }}>
              <input className="input mono-n" aria-label="Pass code" placeholder="6-character code" value={code} onChange={(e) => { setCode(clean(e.target.value)); setFound(null); }} onKeyDown={(e) => e.key === 'Enter' && !request && lookup()} style={{ letterSpacing: '0.25em', fontSize: 20, textTransform: 'uppercase', flex: 1 }} maxLength={9} autoFocus />
              <Button variant="ghost" icon={scanning ? CameraOff : Camera} onClick={scanning ? stop : scan}>{scanning ? 'Stop' : 'Scan QR'}</Button>
            </div>
            {!request && !found && <Button loading={busy} disabled={clean(code).length !== 6} onClick={() => lookup()}>Look up pass</Button>}
          </div>
        )}

        {r && (
          <div className="card flat" style={{ padding: 16 }}>
            <div className="label">{r.code} · {found?.role === 'courier' ? 'Pickup job' : r.mode === 'pickup' ? 'Courier pickup' : 'Drop-off'}</div>
            <div className="title" style={{ fontSize: 16, marginTop: 4 }}>{r.item_title}</div>
            <div className="small muted">{r.user_district || ''} · {r.action}{r.materials ? ` · ${r.materials.map((m) => meta.categories[m].label).join(', ')}` : ` · est. ${r.est_weight_kg} kg`}</div>
            {found?.expired && <p className="small" style={{ color: '#9A2B12', marginTop: 6 }}>Expired: ask the citizen to create a new pass.</p>}
          </div>
        )}

        {r && isPass && next === 'completed' && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="label row" style={{ gap: 6 }}><Scale size={13} /> Weight received per material (kg)</div>
            {r.materials.map((m) => (
              <div key={m} className="row between" style={{ gap: 12 }}>
                <span className="small" style={{ fontWeight: 600 }}>{meta.categories[m].label} <span className="faint">· max {meta.rules.maxRecyclableKg[m]} kg</span></span>
                <input className="input mono-n" type="number" min="0" step="0.1" aria-label={`${m} kg`} value={weights[m] ?? ''} onChange={(e) => setWeights((w) => ({ ...w, [m]: e.target.value }))} style={{ width: 110 }} />
              </div>
            ))}
          </div>
        )}
        {r && (needsKg || optionalKg) && (
          <div className="field"><label htmlFor="vp-kg"><Scale size={12} style={{ verticalAlign: -1 }} /> Weight received (kg){optionalKg ? ' · optional' : ''}</label>
            <input id="vp-kg" className="input mono-n" type="number" min="0" step="0.1" placeholder={String(r.est_weight_kg)} value={kg} onChange={(e) => setKg(e.target.value)} />
          </div>
        )}

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="ghost" onClick={() => { stop(); onClose(); }}>Cancel</Button>
          <Button variant="signal" loading={busy} disabled={!ready || found?.expired} onClick={submit}>{next === 'in_transit' ? 'Confirm collection' : 'Confirm & credit points'}</Button>
        </div>
      </div>
    </Modal>
  );
}
