import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Eye, Lock, MapPin, Search, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, useLive } from '../lib/store.jsx';
import { celebrate } from '../lib/fx.js';
import { euro, timeAgo } from '../lib/util.js';
import { Avatar, Button, Empty, Modal, Page, PageHead, PassQR, Photo, Pills, Skeleton, Status, ease, itemSrc } from '../components/ui.jsx';

export default function Marketplace() {
  const { meta, user } = useApp();
  const [params, setParams] = useSearchParams();
  const mine = params.get('mine') === '1';
  const bought = params.get('bought') === '1';
  const mode = mine ? 'mine' : bought ? 'bought' : 'all';
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState('new');
  const [rows, setRows] = useState(null);
  const [openId, setOpenId] = useState(params.get('open'));
  const seq = useRef(0);
  const load = async () => {
    const id = ++seq.current;
    const qs = new URLSearchParams({ q, category, kind, sort, ...(mine ? { mine: 1 } : {}), ...(bought ? { bought: 1 } : {}) });
    const data = await api.get(`/listings?${qs}`);
    if (id === seq.current) setRows(data); // ignore responses that a newer query has superseded
  };
  useEffect(() => { setRows(null); }, [mode]);
  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t); }, [q, category, kind, sort, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useLive(['listing', 'points'], () => load());

  return (
    <Page>
      <PageHead label="Second-hand marketplace" title={mine ? ['Your', <em key="e">listings.</em>] : bought ? ['Your', <em key="e">reservations.</em>] : ['Things with', <em key="e">a story.</em>]} lead="Buy, swap or pick up for free from neighbours across Greece. Every trade keeps something in use.">
        {user.role === 'citizen' && <Pills id="mine" value={mode} onChange={(v) => setParams(v === 'mine' ? { mine: '1' } : v === 'bought' ? { bought: '1' } : {})} options={[{ value: 'all', label: 'Browse' }, { value: 'mine', label: 'Selling' }, { value: 'bought', label: 'Reserved' }]} />}
      </PageHead>

      {mode === 'all' && (
        <div className="stack s2" style={{ marginBottom: 30 }}>
          <div className="row wr">
            <div style={{ position: 'relative', flex: '1 1 280px' }}>
              <Search size={17} style={{ position: 'absolute', left: 16, top: 16 }} className="faint" />
              <input className="input" style={{ paddingLeft: 44 }} placeholder="Search lamps, bikes, books…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search listings" />
            </div>
            <Pills id="kind" value={kind} onChange={setKind} options={[{ value: '', label: 'All' }, { value: 'sale', label: 'For sale' }, { value: 'free', label: 'Free' }, { value: 'swap', label: 'Swap' }]} />
            <select className="select" style={{ width: 170 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="new">Newest</option><option value="near">Nearest to me</option><option value="price">Lowest price</option><option value="popular">Most viewed</option></select>
          </div>
          <div className="row" style={{ overflowX: 'auto', gap: 6, paddingBottom: 2 }}>
            <button className={`tag btnlike ${!category ? 'on' : ''}`} onClick={() => setCategory('')}>Everything</button>
            {meta && Object.entries(meta.categories).filter(([k]) => !['plastic', 'metal', 'paper', 'batteries'].includes(k)).map(([k, c]) => (
              <button key={k} className={`tag btnlike ${category === k ? 'on' : ''}`} onClick={() => setCategory(k)}>{c.label}</button>
            ))}
          </div>
        </div>
      )}

      {!rows ? (
        <div className="mgrid">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="stack"><Skeleton h={290} r={16} /><Skeleton h={14} w="70%" /></div>)}</div>
      ) : rows.length === 0 ? (
        <Empty title={mine ? 'No listings yet' : bought ? 'No reservations yet' : 'Nothing matches'} body={mine ? 'Scan an item and choose Sell or Give away.' : bought ? 'Reserve something in Browse and it will wait for you here.' : 'Try another search or category.'} />
      ) : (
        <div className="mgrid">
          {rows.map((l, i) => (
            <motion.div key={l.id} initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.04, duration: 0.7, ease }}>
              <div className="lcard zoom-host" onClick={() => setOpenId(String(l.id))} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpenId(String(l.id))}>
                <div style={{ position: 'relative' }}>
                  <Photo src={itemSrc(l)} ratio="4/5" alt={l.title} w={600} sizes="(max-width: 760px) 50vw, 25vw" layoutId={`lphoto-${l.id}`} style={{ borderRadius: 16 }} />
                  <span className="price-tag">{l.kind === 'swap' ? 'Swap' : euro(l.price_eur)}</span>
                  {mode !== 'all' && <span style={{ position: 'absolute', left: 12, top: 12, zIndex: 2 }}><Status status={l.status} /></span>}
                </div>
                <div>
                  <div className="row between"><span className="title ellipsis" style={{ fontSize: 15 }}>{l.title}</span></div>
                  <div className="row between"><span className="small muted row" style={{ gap: 4 }}><MapPin size={12} /> {l.district}{l.distance_km != null && !l.mine ? ` · ${l.distance_km} km` : ''}</span><span className="label">−{l.co2_kg} kg CO₂e</span></div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
      <ListingModal id={openId} onClose={() => { setOpenId(null); if (params.get('open')) setParams(mine ? { mine: '1' } : bought ? { bought: '1' } : {}); }} onChanged={load} />
    </Page>
  );
}

function ListingModal({ id, onClose, onChanged }) {
  const { meta, toast, user } = useApp();
  const [l, setL] = useState(null);
  const [stage, setStage] = useState('view');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [mycode, setMycode] = useState(null);
  useEffect(() => { setL(null); setStage('view'); setCode(''); if (id) api.get(`/listings/${id}`).then(setL).catch(() => onClose()); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const reserve = async () => {
    setBusy(true);
    try { const r = await api.post(`/listings/${l.id}/reserve`); setMycode(r.handover_code); setStage('done'); celebrate(); onChanged(); } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };
  const act = async (what) => {
    setBusy(true);
    try {
      const r = await api.post(`/listings/${l.id}/${what}`, what === 'complete' ? { code } : {});
      if (what === 'cancel') toast({ title: 'Reservation cancelled', body: 'The seller was notified; any payment is refunded (demo).' });
      if (what === 'complete') toast({ kind: 'success', title: 'Hand-over verified', body: r.repeat_pair ? 'Repeat trade with the same person within 30 days: no points this time.' : `+${r.points} points · ${r.co2_kg} kg CO₂e avoided` });
      onChanged(); onClose();
    } catch (e) { toast({ kind: 'error', title: e.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!id} onClose={onClose} wide>
      <div className="grid g2" style={{ gap: 0 }}>
        <div style={{ position: 'relative', minHeight: 320 }}>
          {l ? <Photo src={itemSrc(l)} alt={l.title} eager w={1000} layoutId={`lphoto-${l.id}`} style={{ position: 'absolute', inset: 0 }} /> : <div className="skel" style={{ position: 'absolute', inset: 0, borderRadius: 0 }} />}
        </div>
        <div style={{ padding: 30 }} className="stack s2">
          {!l ? <><Skeleton h={22} w="40%" /><Skeleton h={50} /><Skeleton h={80} /></> : stage === 'view' ? (
            <motion.div key="v" className="stack s2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
              <span className="label">{meta?.categories[l.category]?.label} · {meta?.conditions[l.condition]?.label}</span>
              <h2 className="h2">{l.title}</h2>
              <div className="num" style={{ fontSize: 56 }}>{l.kind === 'swap' ? 'Swap' : euro(l.price_eur)}</div>
              <p className="muted">{l.description || 'No description.'}</p>
              <div className="row wr" style={{ gap: 6 }}><span className="tag leaf">Saves {l.co2_kg} kg CO₂e vs new</span><span className="tag"><Eye size={12} /> {l.views} views</span></div>
              <div className="row"><Avatar name={l.seller_name} hue={l.seller_hue} size={36} /><div><div className="title" style={{ fontSize: 15 }}>{l.seller_name}</div><div className="tiny faint">{l.district} · listed {timeAgo(l.created_at)}</div></div></div>
              <div className="hair" />
              {l.mine ? (
                <div className="stack">
                  <div className="row wr"><Status status={l.status} />{l.payment_ref && <span className="tag"><Lock size={12} /> Escrow {l.payment_ref}</span>}</div>
                  {l.status === 'reserved' && (
                    <div className="stack" style={{ gap: 8 }}>
                      <div className="field"><label htmlFor="ho-code">Buyer's hand-over code</label>
                        <input id="ho-code" className="input mono-n" placeholder="Ask the buyer at the hand-over" value={code} maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} style={{ letterSpacing: '0.25em', fontSize: 18 }} />
                      </div>
                      <Button block icon={Check} loading={busy} disabled={code.length !== 6} onClick={() => act('complete')}>Confirm hand-over</Button>
                      <p className="tiny faint">The code proves the buyer received it. It releases the payment and the points.</p>
                    </div>
                  )}
                  {['active', 'reserved'].includes(l.status) && <Button block variant="ghost" loading={busy} onClick={() => act('withdraw')}>Withdraw listing</Button>}
                </div>
              ) : l.bought ? (
                <div className="stack">
                  <div className="row wr"><Status status={l.status} />{l.payment_ref && <span className="tag"><Lock size={12} /> Escrow {l.payment_ref}</span>}</div>
                  <p className="small muted">{l.status === 'reserved' ? `Reserved by you. Meet ${l.seller_name} in ${l.district} and give them this code when you receive the item. That confirms the sale and you earn +15 points.` : 'Handed over. Enjoy it!'}</p>
                  {l.status === 'reserved' && l.handover_code && <PassQR code={l.handover_code} size={150} caption="Only show this once you have the item." />}
                  {l.status === 'reserved' && <Button block variant="ghost" loading={busy} onClick={() => act('cancel')}>Cancel reservation</Button>}
                </div>
              ) : user.role !== 'citizen' ? <p className="small faint">Operators can view listings but not trade.</p> : l.status !== 'active' ? <span className="tag sun">Already reserved</span> : (
                <Button block size="lg" variant="signal" onClick={() => (l.price_eur > 0 ? setStage('pay') : reserve())} loading={busy} arrow>{l.price_eur > 0 ? `Reserve for ${euro(l.price_eur)}` : l.kind === 'swap' ? 'Propose a swap' : 'Reserve for free'}</Button>
              )}
            </motion.div>
          ) : stage === 'pay' ? (
            <motion.div key="p" className="stack s2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, ease }}>
              <span className="label">Secure checkout</span>
              <h2 className="h2">Hold it in escrow.</h2>
              <div className="card flat" style={{ padding: 18 }}>
                <div className="row between"><span>{l.title}</span><span className="mono-n">{euro(l.price_eur)}</span></div>
                <div className="row between small faint" style={{ marginTop: 6 }}><span>Platform fee</span><span className="mono-n">€0.00</span></div>
                <div className="perf" style={{ margin: '14px -18px' }} />
                <div className="row between"><strong>Total</strong><span className="num" style={{ fontSize: 34 }}>{euro(l.price_eur)}</span></div>
              </div>
              <p className="small muted row top" style={{ gap: 8 }}><ShieldCheck size={16} style={{ flex: '0 0 16px', marginTop: 2 }} /> Demo payment: no card is charged. In production a PSD2-compliant gateway (e.g. Stripe with 3-D Secure) handles this step and RecyclingHub never sees card data.</p>
              <div className="row between"><Button variant="ghost" onClick={() => setStage('view')}>Back</Button><Button variant="signal" size="lg" icon={Lock} loading={busy} onClick={reserve}>Pay {euro(l.price_eur)} · demo</Button></div>
            </motion.div>
          ) : (
            <motion.div key="d" className="stack s2" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease }}>
              <motion.div className="stamp" style={{ color: 'var(--signal)', alignSelf: 'flex-start' }} initial={{ scale: 2, rotate: -40, opacity: 0 }} animate={{ scale: 1, rotate: -12, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 13 }}><span>Reserved<b>for you</b>{new Date().getFullYear()}</span></motion.div>
              <h2 className="h2">It’s yours.</h2>
              <p className="muted">{l.seller_name} has been notified. When you receive the item, give them this code; that confirms the sale and earns you +15 points.</p>
              {mycode && <PassQR code={mycode} size={150} caption="Also in Marketplace → Reserved." />}
              <Button onClick={onClose}>Done</Button>
            </motion.div>
          )}
        </div>
      </div>
    </Modal>
  );
}
