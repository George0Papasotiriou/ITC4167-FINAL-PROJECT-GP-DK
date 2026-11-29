import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Copy, Download, LocateFixed, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { celebrate } from '../lib/fx.js';
import { Avatar, Button, Modal, OtpInput, Page, PageHead, Stagger, Switch, ease, rise } from '../components/ui.jsx';

export default function Privacy() {
  const { user, setUser, meta, toast, logout } = useApp();
  const navigate = useNavigate();
  const [name, setName] = useState(user.name);
  const [place, setPlace] = useState(user.district || '');
  const [consents, setConsents] = useState(user.consents);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (extra = {}) => {
    try {
      const { user: u } = await api.patch('/me', { name, place, consents, ...extra });
      setUser(u); setPlace(u.district);
      toast({ kind: 'success', title: 'Saved', body: 'Your preferences were updated and logged.' });
    } catch (e) { toast({ kind: 'error', title: e.message }); }
  };
  const toggle = (k) => (v) => { const next = { ...consents, [k]: v }; setConsents(next); save({ consents: next }); };
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => save({ lat: Math.round(p.coords.latitude * 100) / 100, lng: Math.round(p.coords.longitude * 100) / 100, place: undefined }), () => toast({ kind: 'warning', title: 'Location unavailable' }));
  const exportData = async () => {
    const data = await api.get('/me/export');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'recyclinghub-my-data.json'; a.click(); URL.revokeObjectURL(a.href);
    toast({ kind: 'success', title: 'Export ready', body: 'Your data was downloaded as JSON.' });
  };
  const erase = async () => {
    setBusy(true);
    try { await api.del('/me'); setUser(null); navigate('/'); } catch (e) { toast({ kind: 'warning', title: e.message }); setConfirm(false); } finally { setBusy(false); }
  };

  return (
    <Page>
      <PageHead label="Privacy & security" title={['Your data,', <em key="e">your rules.</em>]} lead="We collect the minimum, explain why, protect your sign-in with two-factor authentication, and let you take everything with you or erase it." />
      <Stagger className="split" style={{ gap: 30 }}>
        <motion.div variants={rise} className="stack s3">
          <TwoFactor />
          <div className="card">
            <div className="row" style={{ marginBottom: 18 }}><Avatar name={user.name} hue={user.avatar_hue} size={52} /><div><div className="h3">{user.name}</div><div className="small faint">{user.email} · {user.role}</div></div></div>
            <div className="stack s2">
              <div className="field"><label htmlFor="pv-name">Display name</label><input id="pv-name" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
              {user.role === 'citizen' && (
                <div className="field"><label htmlFor="pv-area">Home area (used for matching)</label>
                  <div className="row" style={{ gap: 8 }}>
                    <select id="pv-area" className="select" value={place} onChange={(e) => setPlace(e.target.value)}>{(meta?.places || []).map((p) => <option key={p.name} value={p.name}>{p.label}</option>)}</select>
                    <button className="icon-btn" style={{ borderRadius: 12, width: 50, height: 50, flex: '0 0 50px' }} onClick={locate} title="Use my approximate location" aria-label="Use my approximate location"><LocateFixed size={18} /></button>
                  </div>
                </div>
              )}
              <Button onClick={() => save()} style={{ alignSelf: 'flex-start' }}>Save profile</Button>
            </div>
          </div>
        </motion.div>
        <motion.div variants={rise} className="stack s3">
          <div className="card">
            <div className="section-title"><span className="h3">Consent</span><span className="label">changes are audited</span></div>
            <div className="list">
              {[
                ['location', 'Area matching', 'Match me with partners near my area. Photos never carry GPS.'],
                ['analytics', 'Anonymous statistics', 'Count my anonymised actions in city open data.'],
                ['marketing', 'Partner offers', 'Tell me about rewards and offers from partners.'],
              ].map(([k, t, b]) => (
                <div key={k} className="list-row" style={{ alignItems: 'flex-start' }}>
                  <div className="grow"><div className="title" style={{ fontSize: 15 }}>{t}</div><p className="small muted">{b}</p></div>
                  <Switch on={!!consents[k]} onChange={toggle(k)} label={t} />
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <div className="section-title"><span className="h3">Your rights</span><span className="label">GDPR Art. 15 · 17 · 20</span></div>
            <div className="stack">
              <Button variant="ghost" icon={Download} onClick={exportData}>Download all my data</Button>
              <Button variant="danger" icon={Trash2} onClick={() => setConfirm(true)}>Erase my account</Button>
              <Button variant="ghost" icon={LogOut} onClick={async () => { await logout(); navigate('/'); }}>Sign out</Button>
            </div>
          </div>
          <div className="card flat">
            <span className="label">How we protect you</span>
            <ul className="small muted" style={{ margin: '12px 0 0', paddingLeft: 18, lineHeight: 1.8 }}>
              <li>Photos are resized on your device; EXIF/GPS is removed before upload.</li>
              <li>Passwords hashed with bcrypt; sessions in http-only cookies over TLS.</li>
              <li>2FA secrets encrypted at rest (AES-256-GCM); codes can’t be replayed.</li>
              <li>Partners only see requests routed to them; operators see no contact details.</li>
              <li>Every sensitive action is written to an audit log and watched for anomalies.</li>
            </ul>
          </div>
        </motion.div>
      </Stagger>
      <Modal open={confirm} onClose={() => setConfirm(false)}>
        <div className="h2">Erase your account?</div>
        <p className="muted small" style={{ margin: '10px 0 22px' }}>Your profile, photos, notes and notifications will be deleted. Anonymous impact totals stay in city statistics. This cannot be undone.</p>
        <div className="row" style={{ justifyContent: 'flex-end' }}><Button variant="ghost" onClick={() => setConfirm(false)}>Keep my account</Button><Button variant="danger" icon={Trash2} loading={busy} onClick={erase}>Erase permanently</Button></div>
      </Modal>
    </Page>
  );
}

function TwoFactor() {
  const { user, setUser, toast } = useApp();
  const [status, setStatus] = useState(null);
  const [flow, setFlow] = useState(null); // setup | codes | disable
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const refresh = () => api.get('/auth/mfa/status').then(setStatus).catch(() => {});
  useEffect(() => { refresh(); }, []);

  const start = async () => { setErr(''); setCode(''); setBusy(true); try { setSetup(await api.post('/auth/mfa/setup')); setFlow('setup'); } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); } };
  const enable = async (c = code) => {
    setBusy(true); setErr('');
    try { const r = await api.post('/auth/mfa/enable', { code: c }); setCodes(r.recovery_codes); setFlow('codes'); setUser({ ...user, mfa_enabled: true }); refresh(); celebrate(); } catch (e) { setErr(e.message); setCode(''); } finally { setBusy(false); }
  };
  const disable = async (c = code) => {
    setBusy(true); setErr('');
    try { await api.post('/auth/mfa/disable', { code: c }); setFlow(null); setUser({ ...user, mfa_enabled: false }); refresh(); toast({ title: 'Two-factor authentication turned off' }); } catch (e) { setErr(e.message); setCode(''); } finally { setBusy(false); }
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`RecyclingHub recovery codes for ${user.email}\nEach code works once.\n\n${codes.join('\n')}\n`], { type: 'text/plain' }));
    a.download = 'recyclinghub-recovery-codes.txt'; a.click(); URL.revokeObjectURL(a.href);
  };
  const on = status?.enabled;

  return (
    <div className="card ink" style={{ padding: 26 }}>
      <div className="row between top">
        <div className="stack s0">
          <span className="label row" style={{ gap: 6 }}><ShieldCheck size={14} /> Two-factor authentication</span>
          <div className="h2" style={{ marginTop: 10 }}>{on ? <>Your account is <em style={{ color: '#7FD49C' }}>locked tight.</em></> : <>Add a <em style={{ color: 'var(--signal)' }}>second lock.</em></>}</div>
        </div>
        <motion.span key={String(on)} className="tag" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={on ? { background: '#7FD49C', color: '#0B2A19', boxShadow: 'none' } : { background: 'rgba(246,242,234,.12)', color: 'var(--paper-hi)', boxShadow: 'none' }}>{on ? 'On' : 'Off'}</motion.span>
      </div>
      <p className="muted small" style={{ margin: '14px 0 20px', maxWidth: 460 }}>{on ? `Sign-in needs a code from your authenticator app. ${status.recovery_left} recovery codes left.` : 'Use Google Authenticator, Microsoft Authenticator, 1Password or any TOTP app. Even with your password, nobody gets in without your phone.'}</p>
      {user.is_demo && !on && <p className="tiny" style={{ color: 'rgba(246,242,234,.6)', marginBottom: 14 }}>Demo accounts skip 2FA on the one-click demo buttons so the class demo never blocks. Create your own account to see the full sign-in flow.</p>}
      {on ? <Button variant="light" onClick={() => { setFlow('disable'); setCode(''); setErr(''); }}>Turn off</Button> : <Button variant="signal" loading={busy} onClick={start} arrow>Set up 2FA</Button>}

      <Modal open={flow === 'setup'} onClose={() => setFlow(null)}>
        {setup && (
          <div className="stack s2">
            <span className="label">Step 1 of 2 · scan</span>
            <div className="h2">Scan with your authenticator.</div>
            <p className="small muted">Open Google Authenticator → <strong>+</strong> → <strong>Scan a QR code</strong>.</p>
            <motion.img src={setup.qr} alt="QR code for your authenticator app" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease }} style={{ width: 220, height: 220, alignSelf: 'center', borderRadius: 14, boxShadow: '0 0 0 1px var(--line)' }} />
            <div className="stack s0" style={{ alignItems: 'center' }}>
              <span className="label">Can’t scan? Enter this key</span>
              <button className="mono-n row" style={{ gap: 8, fontSize: 15, letterSpacing: '.06em', padding: '8px 12px' }} onClick={() => { navigator.clipboard?.writeText(setup.secret.replace(/ /g, '')); toast({ title: 'Key copied' }); }}>{setup.secret} <Copy size={14} /></button>
            </div>
            <div className="perf" style={{ margin: '6px -28px' }} />
            <span className="label">Step 2 of 2 · confirm</span>
            <p className="small muted">Enter the 6-digit code the app shows now.</p>
            <OtpInput value={code} onChange={setCode} onComplete={(c) => enable(c)} disabled={busy} autoFocus={false} />
            {err && <p className="small" style={{ color: '#962A16' }}>{err}</p>}
            <Button block size="lg" loading={busy} disabled={code.length !== 6} onClick={() => enable()}>Turn on 2FA</Button>
          </div>
        )}
      </Modal>

      <Modal open={flow === 'codes'} onClose={() => setFlow(null)}>
        <div className="stack s2">
          <motion.div className="stamp" style={{ color: 'var(--leaf)', alignSelf: 'flex-start' }} initial={{ scale: 2, rotate: -40, opacity: 0 }} animate={{ scale: 1, rotate: -12, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 13 }}><span>Secured<b>2FA on</b>{new Date().getFullYear()}</span></motion.div>
          <div className="h2">Save your recovery codes.</div>
          <p className="small muted">If you lose your phone, each code lets you sign in once. We’ll never show them again.</p>
          <div className="grid g2" style={{ gap: 8 }}>{codes.map((c, i) => <motion.div key={c} className="mono-n" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--paper-hi)', boxShadow: 'inset 0 0 0 1px var(--line)', textAlign: 'center', fontSize: 15 }}>{c}</motion.div>)}</div>
          <div className="row wr"><Button variant="ghost" icon={Download} onClick={download}>Download .txt</Button><Button variant="ghost" icon={Copy} onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>Copy</Button></div>
          <Button block onClick={() => setFlow(null)}>I’ve saved them</Button>
        </div>
      </Modal>

      <Modal open={flow === 'disable'} onClose={() => setFlow(null)}>
        <div className="stack s2">
          <div className="h2">Turn off 2FA?</div>
          <p className="small muted">Enter a current code from your authenticator to confirm.</p>
          <OtpInput value={code} onChange={setCode} onComplete={(c) => disable(c)} disabled={busy} />
          {err && <p className="small" style={{ color: '#962A16' }}>{err}</p>}
          <Button variant="danger" block loading={busy} disabled={code.length !== 6} onClick={() => disable()}>Turn off</Button>
        </div>
      </Modal>
    </div>
  );
}
