import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, ScanLine } from 'lucide-react';
import { useFetch, useLive } from '../lib/store.jsx';
import { euro, timeAgo } from '../lib/util.js';
import { Card, Count, Empty, LinkButton, Lines, Page, Photo, SkeletonPage, Stagger, Status, ease, itemSrc, rise } from '../components/ui.jsx';

const FLOW = ['requested', 'accepted', 'scheduled', 'in_transit', 'completed'];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

export default function Home() {
  const { data, loading, reload } = useFetch('/me/home');
  useLive(['request', 'points', 'listing'], () => reload(true));
  if (loading && !data) return <SkeletonPage />;
  if (!data) return null;
  const { user, impact, open, drafts, picks, tips } = data;
  const lvl = impact.level;
  return (
    <Page>
      <div className="page-head">
        <div>
          <motion.div className="label" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · {user.district}</motion.div>
          <Lines className="h1" lines={[`${greeting()},`, <em key="n">{user.name.split(' ')[0]}.</em>]} />
        </div>
        <LinkButton to="/scan" variant="signal" size="lg" icon={ScanLine}>Scan an item</LinkButton>
      </div>

      <Stagger className="stack s4">
        <motion.section variants={rise}>
          <div className="ledger">
            <div><span className="label">Points</span><span className="num"><Count value={impact.points} /></span><span className="tiny faint">{lvl.next ? `${lvl.nextMin - impact.points} to ${lvl.next}` : 'Top level'}</span></div>
            <div><span className="label">kg CO₂e avoided</span><span className="num"><Count value={impact.co2_kg} decimals={1} /></span><span className="tiny faint">≈ {impact.equivalents.car_km} km not driven</span></div>
            <div><span className="label">kg kept from landfill</span><span className="num"><Count value={impact.kg_diverted} decimals={1} /></span><span className="tiny faint">{impact.actions} verified second lives</span></div>
            <div><span className="label">Level</span><span className="num" style={{ fontStyle: 'italic' }}>{lvl.name}</span><span className="tiny faint">{impact.streak_weeks}-week streak</span></div>
          </div>
          <div className="row" style={{ marginTop: 14, gap: 12 }}>
            <span className="label" style={{ flex: '0 0 auto' }}>{lvl.name}</span>
            <div style={{ flex: 1, height: 2, background: 'var(--paper-2)', borderRadius: 2, overflow: 'hidden' }}><motion.div initial={{ scaleX: 0 }} animate={{ scaleX: lvl.progress }} transition={{ duration: 1.6, ease, delay: 0.3 }} style={{ height: '100%', background: 'var(--signal)', transformOrigin: 'left' }} /></div>
            <span className="label" style={{ flex: '0 0 auto' }}>{lvl.next || '—'}</span>
          </div>
        </motion.section>

        <motion.section variants={rise}>
          <div className="section-title"><h2 className="h2">In motion</h2><Link to="/requests" className="link small">All items <ArrowRight size={14} /></Link></div>
          {open.length === 0 && drafts.length === 0 ? (
            <Card><Empty title="Nothing in motion" body="Scan something you no longer need and we’ll find its best next life." action={<LinkButton to="/scan" size="sm">Scan now</LinkButton>} /></Card>
          ) : (
            <div className="grid g3">
              {drafts.map((d) => (
                <Link key={`d${d.id}`} to={`/scan?item=${d.id}`} className="passport lift zoom-host card pad0" style={{ display: 'block' }}>
                  <span className="hole" />
                  <Photo src={itemSrc(d)} ratio="16/10" alt={d.title} w={600} />
                  <div style={{ padding: '16px 18px 18px' }} className="stack s0">
                    <div className="row between"><span className="tag sun">Needs a decision</span><span className="label">{timeAgo(d.created_at)}</span></div>
                    <div className="title" style={{ marginTop: 10 }}>{d.title}</div>
                    <span className="small muted row" style={{ gap: 6 }}>Choose its next life <ArrowUpRight size={14} /></span>
                  </div>
                </Link>
              ))}
              {open.map((r) => {
                const step = FLOW.indexOf(r.status);
                return (
                  <Link key={r.id} to={`/requests/${r.id}`} className="passport lift zoom-host card pad0" style={{ display: 'block' }}>
                    <span className="hole" />
                    <Photo src={itemSrc(r)} ratio="16/10" alt={r.item_title} w={600} />
                    <div style={{ padding: '16px 18px 18px' }} className="stack s0">
                      <div className="row between"><Status status={r.status} /><span className="mono-n tiny faint">{r.code}</span></div>
                      <div className="title ellipsis" style={{ marginTop: 10 }}>{r.item_title}</div>
                      <span className="small muted ellipsis">{r.action} · {r.partner_name}</span>
                      <div className="steps-dots" style={{ marginTop: 12 }}>{FLOW.map((s, i) => <i key={s} className={i <= step ? 'on' : ''} />)}</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </motion.section>

        <motion.section variants={rise} className="split">
          <div>
            <div className="section-title"><h2 className="h2">Worth knowing</h2><span className="label">AI insights</span></div>
            <div className="list" style={{ borderTop: '1px solid var(--ink)' }}>
              {tips.map((t, i) => (
                <div key={i} className="list-row" style={{ alignItems: 'flex-start', padding: '18px 0' }}>
                  <span className="serif" style={{ fontSize: 34, lineHeight: 0.8, color: 'var(--signal)', width: 34 }}>{['i', 'ii', 'iii'][i]}</span>
                  <div className="grow"><div className="title">{t.title}</div><p className="small muted" style={{ marginTop: 4 }}>{t.body}</p></div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="section-title"><h2 className="h2">Near you</h2><Link to="/marketplace" className="link small">Market <ArrowRight size={14} /></Link></div>
            <div className="grid g2" style={{ gap: 14 }}>
              {picks.slice(0, 4).map((p) => (
                <Link key={p.id} to={`/marketplace?open=${p.id}`} className="lcard zoom-host">
                  <div style={{ position: 'relative' }}>
                    <Photo src={itemSrc(p)} ratio="1/1" alt={p.title} w={500} sizes="200px" style={{ borderRadius: 14 }} />
                    <span className="price-tag">{euro(p.price_eur)}</span>
                  </div>
                  <div><div className="small ellipsis" style={{ fontWeight: 600 }}>{p.title}</div><div className="label">{p.district}{p.distance_km != null ? ` · ${p.distance_km} km` : ''}</div></div>
                </Link>
              ))}
            </div>
          </div>
        </motion.section>
      </Stagger>
    </Page>
  );
}
