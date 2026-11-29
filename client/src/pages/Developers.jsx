import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, Download, KeyRound } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, useFetch } from '../lib/store.jsx';
import { Button, Page, PageHead, Stagger, ease, rise } from '../components/ui.jsx';

export default function Developers() {
  const { user, toast } = useApp();
  const spec = useFetch('/openapi.json');
  const [key, setKey] = useState(null);
  const [copied, setCopied] = useState(false);
  const origin = window.location.origin;
  const rotate = async () => {
    try { const r = await api.post('/partner/api-key'); setKey(r.api_key); toast({ kind: 'success', title: 'New API key issued', body: 'Copy it now; it won’t be shown again.' }); } catch (e) { toast({ kind: 'error', title: e.message }); }
  };
  const copy = (t) => { navigator.clipboard?.writeText(t); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const paths = spec.data ? Object.entries(spec.data.paths).flatMap(([p, ops]) => Object.entries(ops).map(([m, o]) => ({ p, m: m.toUpperCase(), o }))) : [];
  const k = key || '<YOUR_API_KEY>';
  return (
    <Page>
      <PageHead label="Interoperability" title={['Plug in.', <em key="e">Stay in sync.</em>]} lead="A versioned REST API (OpenAPI 3.0), open-data endpoints and real-time events let partner ERPs, POS systems, IoT bins and city dashboards connect straight to the ecosystem.">
        <a className="btn ghost" href="/api/openapi.json" target="_blank" rel="noreferrer"><Download size={16} /> openapi.json</a>
      </PageHead>
      <Stagger className="split" style={{ gap: 30 }}>
        <motion.div variants={rise} className="stack s3">
          {user.role === 'partner' && (
            <div className="card ink" style={{ padding: 26 }}>
              <span className="label row" style={{ gap: 6 }}><KeyRound size={14} /> API key</span>
              <div className="h3" style={{ margin: '10px 0 8px' }}>Your organisation’s key</div>
              <p className="small muted" style={{ marginBottom: 16 }}>Stored only as a SHA-256 hash: we can never show an existing key again. Rotating revokes the old one instantly.</p>
              {key ? (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease }} className="row" style={{ gap: 8 }}>
                  <code className="mono-n" style={{ flex: 1, padding: '12px 14px', borderRadius: 10, background: 'rgba(246,242,234,.08)', fontSize: 13, overflow: 'auto' }}>{key}</code>
                  <button className="icon-btn" style={{ color: 'var(--paper-hi)', boxShadow: 'inset 0 0 0 1px rgba(246,242,234,.2)' }} onClick={() => copy(key)} aria-label="Copy key">{copied ? <Check size={16} /> : <Copy size={16} />}</button>
                </motion.div>
              ) : <Button variant="signal" onClick={rotate} arrow>Generate new key</Button>}
            </div>
          )}
          <div>
            <div className="section-title"><h2 className="h2">Endpoints</h2><span className="label">base /api</span></div>
            <div className="list" style={{ borderTop: '1px solid var(--ink)' }}>
              {paths.map(({ p, m, o }) => (
                <div key={p + m} className="list-row" style={{ alignItems: 'flex-start' }}>
                  <span className={`method ${m}`}>{m}</span>
                  <div className="grow"><code className="mono-n small" style={{ fontWeight: 500 }}>{p}</code><div className="small muted">{o.summary}</div></div>
                  <span className="label">{o.security ? 'API key' : 'public'}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
        <motion.div variants={rise} className="stack s3">
          <div className="stack">
            <span className="label">Pull open requests into your system</span>
            <pre className="code">{`curl ${origin}/api/v1/partner/requests?status=requested \\
  -H "X-API-Key: ${k}"`}</pre>
          </div>
          <div className="stack">
            <span className="label">Mark a request complete from a warehouse scanner</span>
            <pre className="code">{`curl -X PATCH ${origin}/api/v1/partner/requests/42 \\
  -H "X-API-Key: ${k}" -H "Content-Type: application/json" \\
  -d '{"status":"completed","note":"Weighed 1.4 kg"}'`}</pre>
          </div>
          <div className="stack">
            <span className="label">Publish live capacity (e.g. from an IoT bin sensor)</span>
            <pre className="code">{`curl -X PUT ${origin}/api/v1/partner/capacity \\
  -H "X-API-Key: ${k}" -H "Content-Type: application/json" \\
  -d '{"capacity": 55}'`}</pre>
          </div>
          <div className="card flat">
            <div className="title">Real-time events</div>
            <p className="small muted" style={{ marginTop: 6 }}>Signed-in clients subscribe to <code>/api/events</code> (Server-Sent Events) and receive <code>request</code>, <code>notification</code>, <code>points</code> and <code>stats</code> events within milliseconds, scoped per user, partner and operator. Open-data endpoints return aggregates only (CC BY 4.0).</p>
          </div>
        </motion.div>
      </Stagger>
    </Page>
  );
}
