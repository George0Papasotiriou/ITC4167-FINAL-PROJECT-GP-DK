import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, KeyRound, LocateFixed, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Button, Check, Lines, OtpInput, Photo, Tabs, Wordmark, ease } from '../components/ui.jsx';
import { homeFor } from '../App.jsx';

const VISUALS = [
  { id: 'photo-1784897390386-ed76ed8f79d6', quote: 'One person’s clutter is another’s Sunday morning find.', tag: 'Flea market · Monastiraki' },
  { id: 'photo-1675798227643-da319f8ee8f7', quote: 'Fixed in forty minutes, ridden for another ten years.', tag: 'Repair café · Thessaloniki' },
  { id: 'photo-1604072374690-0e7d7bddd54e', quote: 'A winter coat finds a second winter.', tag: 'Donation · Heraklion' },
];

function strength(p) {
  let s = 0;
  if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(4, s);
}

export default function Auth({ mode }) {
  const isReg = mode === 'register';
  const { setUser, meta, toast } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ name: '', email: '', password: '', place: 'Pangrati', terms: false, analytics: true, location: true, marketing: false, lat: null, lng: null });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [mfa, setMfa] = useState(null); // { token, hint }
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [v, setV] = useState(0);
  const [locating, setLocating] = useState(false);
  useEffect(() => { const t = setInterval(() => setV((x) => (x + 1) % VISUALS.length), 6000); return () => clearInterval(t); }, []);
  const set = (k) => (val) => setF((x) => ({ ...x, [k]: val?.target ? val.target.value : val }));
  const regions = useMemo(() => {
    const g = new Map();
    (meta?.places || []).forEach((p) => { const r = p.city === 'Athens' ? 'Athens' : p.region; if (!g.has(r)) g.set(r, []); g.get(r).push(p); });
    return [...g.entries()];
  }, [meta]);

  const finish = (user) => { setUser(user); nav(loc.state?.from || homeFor(user)); };

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      if (isReg) {
        const { user } = await api.post('/auth/register', { name: f.name, email: f.email, password: f.password, place: f.place, lat: f.lat, lng: f.lng, consents: { terms: f.terms, analytics: f.analytics, location: f.location, marketing: f.marketing } });
        toast({ kind: 'success', title: 'Your passport is ready', body: '+25 welcome points. Secure it with 2FA in Privacy & security.' });
        finish(user);
      } else {
        const r = await api.post('/auth/login', { email: f.email, password: f.password });
        if (r.mfa_required) { setMfa({ token: r.mfa_token, hint: r.hint }); setCode(''); } else finish(r.user);
      }
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const verify = async (c = code) => {
    setErr(''); setBusy(true);
    try {
      const r = await api.post('/auth/mfa/verify', { mfa_token: mfa.token, code: c });
      if (r.recovery_left != null) toast({ kind: 'warning', title: 'Recovery code used', body: `${r.recovery_left} codes left. Generate new ones if you lost your phone.` });
      finish(r.user);
    } catch (e2) { setErr(e2.message); setCode(''); } finally { setBusy(false); }
  };

  const locate = () => {
    if (!navigator.geolocation) return setErr('Location is not available in this browser');
    setLocating(true);
    navigator.geolocation.getCurrentPosition((pos) => {
      const lat = Math.round(pos.coords.latitude * 100) / 100;
      const lng = Math.round(pos.coords.longitude * 100) / 100;
      let best = null; let bd = Infinity;
      (meta?.places || []).forEach((p) => { const d = (p.lat - lat) ** 2 + (p.lng - lng) ** 2; if (d < bd) { bd = d; best = p; } });
      setF((x) => ({ ...x, lat, lng, place: best?.name || x.place, location: true }));
      setLocating(false);
    }, () => { setLocating(false); setErr('We could not get your location. Pick your area instead.'); }, { maximumAge: 600000, timeout: 10000 });
  };

  const demo = async () => {
    setBusy(true);
    try { const { user } = await api.post('/auth/demo', { role: 'citizen' }); finish(user); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const s = strength(f.password);
  const visual = VISUALS[v];

  return (
    <div className="auth">
      <div className="auth-visual">
        <AnimatePresence initial={false}>
          <motion.div key={visual.id} style={{ position: 'absolute', inset: 0 }} initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.4, ease }}>
            <Photo src={visual.id} alt="" eager w={1400} sizes="50vw" style={{ position: 'absolute', inset: 0 }} />
          </motion.div>
        </AnimatePresence>
        <div className="veil" />
        <div style={{ position: 'absolute', zIndex: 2, inset: 0, padding: 34, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', color: 'var(--paper-hi)' }}>
          <Link to="/" className="wordmark" style={{ color: 'var(--paper-hi)' }}><span>Recycling<i>Hub</i></span></Link>
          <AnimatePresence mode="popLayout">
            <motion.div key={visual.quote} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.9, ease }} className="stack s2">
              <span className="tag" style={{ alignSelf: 'flex-start', background: 'rgba(251,249,244,.92)' }}>{visual.tag}</span>
              <p className="serif" style={{ fontSize: 'clamp(30px, 3.2vw, 46px)', lineHeight: 1.02, maxWidth: 520 }}>“{visual.quote}”</p>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="auth-form">
        <div style={{ width: '100%', maxWidth: 440, margin: '0 auto' }}>
          <div className="row between" style={{ marginBottom: 40 }}>
            <Link to="/" className="row small muted"><ArrowLeft size={16} /> Back</Link>
            <span className="show-m"><Wordmark size={20} /></span>
          </div>
          <>
            {mfa ? (
              <motion.div key="mfa" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.6, ease }} className="stack s3">
                <div className="stack">
                  <span className="label row" style={{ gap: 8 }}><ShieldCheck size={14} /> Two-step verification</span>
                  <Lines className="h1" lines={['One more', <em key="e">step.</em>]} />
                  <p className="muted">{recovery ? 'Enter one of the recovery codes you saved when you turned on 2FA.' : <>Open Google Authenticator and enter the 6-digit code for <strong>RecyclingHub ({mfa.hint})</strong>.</>}</p>
                </div>
                {recovery ? (
                  <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="stack">
                    <input className="input mono-n" style={{ fontSize: 22, letterSpacing: '.2em', textAlign: 'center', height: 64 }} placeholder="XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoFocus />
                    <Button type="submit" size="lg" block loading={busy} icon={KeyRound}>Use recovery code</Button>
                  </form>
                ) : (
                  <div className="stack s2">
                    <OtpInput value={code} onChange={setCode} onComplete={(c) => verify(c)} disabled={busy} />
                    <Button size="lg" block loading={busy} onClick={() => verify()} disabled={code.length !== 6}>Verify and sign in</Button>
                  </div>
                )}
                <AnimatePresence>{err && <motion.p key={err} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} className="small" style={{ color: '#962A16' }}>{err}</motion.p>}</AnimatePresence>
                <div className="row between">
                  <button className="link small" onClick={() => { setRecovery((r) => !r); setCode(''); setErr(''); }}>{recovery ? 'Use authenticator code' : 'Lost your phone? Use a recovery code'}</button>
                  <button className="link small faint" onClick={() => { setMfa(null); setErr(''); }}>Cancel</button>
                </div>
              </motion.div>
            ) : (
              <motion.div key={mode} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.6, ease }} className="stack s3">
                <div className="stack">
                  <Lines className="h1" lines={isReg ? ['Open your', <em key="e">passport.</em>] : ['Welcome', <em key="e">back.</em>]} />
                  <p className="muted">{isReg ? 'Give your unwanted things a second life, starting with 25 points on us.' : 'Sign in to continue giving things a second life.'}</p>
                </div>
                <Tabs id="auth" value={isReg ? 'register' : 'login'} onChange={(x) => nav(x === 'register' ? '/register' : '/login')} options={[{ value: 'login', label: 'Sign in' }, { value: 'register', label: 'Create account' }]} />
                <form onSubmit={submit} className="stack s2">
                  {isReg && <div className="field"><label htmlFor="n">Full name</label><input id="n" className="input" value={f.name} onChange={set('name')} autoComplete="name" required /></div>}
                  <div className="field"><label htmlFor="e">Email</label><input id="e" type="email" className="input" value={f.email} onChange={set('email')} autoComplete={isReg ? 'email' : 'username'} required /></div>
                  <div className="field">
                    <label htmlFor="p">Password</label>
                    <input id="p" type="password" className="input" value={f.password} onChange={set('password')} autoComplete={isReg ? 'new-password' : 'current-password'} minLength={isReg ? 8 : undefined} required />
                    {isReg && f.password && (
                      <div className="row" style={{ gap: 4, marginTop: 4 }}>
                        {[0, 1, 2, 3].map((i) => <motion.i key={i} animate={{ background: i < s ? (s >= 3 ? '#1F5D3E' : s === 2 ? '#D99A2B' : '#C2410C') : '#E6DFD2' }} style={{ flex: 1, height: 3, borderRadius: 3 }} />)}
                        <span className="label" style={{ marginLeft: 8 }}>{['Too short', 'Weak', 'Okay', 'Strong', 'Excellent'][s]}</span>
                      </div>
                    )}
                  </div>
                  {isReg && (<>
                    <div className="field">
                      <label htmlFor="pl">Where do you live? · Pilot: Municipality of Athens</label>
                      <div className="row" style={{ gap: 8 }}>
                        <select id="pl" className="select" value={f.place} onChange={(e) => setF((x) => ({ ...x, place: e.target.value, lat: null, lng: null }))}>
                          {regions.map(([r, ps]) => <optgroup key={r} label={r}>{ps.map((p) => <option key={p.name} value={p.name}>{p.label}</option>)}</optgroup>)}
                        </select>
                        <button type="button" className="icon-btn" style={{ width: 50, height: 50, flex: '0 0 50px', borderRadius: 12 }} onClick={locate} title="Use my approximate location" aria-label="Use my approximate location">{locating ? <span className="dot-live" /> : <LocateFixed size={18} />}</button>
                      </div>
                      {f.lat != null ? <span className="tiny faint">Approximate location set ({f.place}). Rounded to ~1 km; we never store exact GPS.</span>
                        : <span className="tiny faint">Outside Athens? Sign up anyway and we'll add you to the waitlist for {meta?.pilot?.expansion?.length || 'other'} cities as the pilot expands.</span>}
                    </div>
                    <div className="stack" style={{ gap: 10 }}>
                      <span className="label">Consent · GDPR</span>
                      <Check checked={f.terms} onChange={set('terms')}>I accept the terms and privacy notice <span className="faint">(required)</span></Check>
                      <Check checked={f.location} onChange={set('location')}>Use my area to match nearby partners</Check>
                      <Check checked={f.analytics} onChange={set('analytics')}>Count my anonymised actions in city statistics</Check>
                      <Check checked={f.marketing} onChange={set('marketing')}>Tell me about partner rewards</Check>
                    </div>
                  </>)}
                  <AnimatePresence>{err && <motion.p key={err} initial={{ opacity: 0 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} className="small" style={{ color: '#962A16' }}>{err}</motion.p>}</AnimatePresence>
                  <Button type="submit" size="lg" block loading={busy} arrow>{isReg ? 'Create account' : 'Sign in'}</Button>
                </form>
                <div className="row" style={{ gap: 12 }}><div className="hair" style={{ flex: 1 }} /><span className="label">or</span><div className="hair" style={{ flex: 1 }} /></div>
                <Button variant="ghost" block onClick={demo} disabled={busy}>Explore with the demo account</Button>
              </motion.div>
            )}
          </>
        </div>
      </div>
    </div>
  );
}
