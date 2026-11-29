import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowUpRight, ScanLine } from 'lucide-react';
import { useFetch, useLive } from '../lib/store.jsx';
import { timeAgo } from '../lib/util.js';
import { Empty, LinkButton, Page, PageHead, Photo, SkeletonPage, Status, Tabs, ease, itemSrc } from '../components/ui.jsx';

const OPEN = ['requested', 'accepted', 'scheduled', 'in_transit'];

export default function Requests() {
  const reqs = useFetch('/requests');
  const items = useFetch('/items');
  const [tab, setTab] = useState('active');
  useLive(['request', 'points'], () => { reqs.reload(true); items.reload(true); });
  const drafts = useMemo(() => (items.data || []).filter((i) => i.status === 'draft'), [items.data]);
  const listed = useMemo(() => (items.data || []).filter((i) => i.status === 'listed'), [items.data]);
  const all = reqs.data || [];
  const rows = useMemo(() => tab === 'active' ? all.filter((x) => OPEN.includes(x.status)) : tab === 'done' ? all.filter((x) => x.status === 'completed') : all.filter((x) => ['rejected', 'cancelled'].includes(x.status)), [all, tab]);
  if (!reqs.data && reqs.loading) return <SkeletonPage />;
  return (
    <Page>
      <PageHead label="Collection tracking" title={['Your items,', <em key="e">in motion.</em>]} lead="Every item you’ve given a second life, updated live by the partners handling it.">
        <LinkButton to="/scan" variant="signal" icon={ScanLine}>Scan new item</LinkButton>
      </PageHead>

      {drafts.length > 0 && (
        <section style={{ marginBottom: 46 }}>
          <div className="section-title"><h2 className="h2">Waiting on you</h2><span className="label">{drafts.length} undecided</span></div>
          <div className="grid g4">
            {drafts.map((d, i) => (
              <motion.div key={d.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.6, ease }}>
                <Link to={`/scan?item=${d.id}`} className="lcard zoom-host">
                  <Photo src={itemSrc(d)} ratio="4/3" alt={d.title} w={500} style={{ borderRadius: 14 }} />
                  <div><div className="title ellipsis" style={{ fontSize: 15 }}>{d.title}</div><div className="small muted row" style={{ gap: 4 }}>Suggested: {d.recommendation?.options?.[0]?.verb} <ArrowUpRight size={13} /></div></div>
                </Link>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      <div className="row between wr" style={{ marginBottom: 8 }}>
        <Tabs id="reqtab" value={tab} onChange={setTab} options={[{ value: 'active', label: `Active · ${all.filter((x) => OPEN.includes(x.status)).length}` }, { value: 'done', label: `Completed · ${all.filter((x) => x.status === 'completed').length}` }, { value: 'closed', label: 'Closed' }]} />
        {listed.length > 0 && <Link to="/marketplace?mine=1" className="link small">{listed.length} on the marketplace <ArrowUpRight size={14} /></Link>}
      </div>
      <div className="list" key={tab}>
        {rows.length === 0 && <Empty title={tab === 'active' ? 'Nothing in motion' : 'Nothing here yet'} body="Choose donate, repair or recycle on a scanned item to see it here." />}
        {rows.map((r, i) => (
          <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.035, duration: 0.5, ease }}>
            <Link to={`/requests/${r.id}`} className="list-row">
              <Photo src={itemSrc(r)} className="thumb" alt="" w={160} sizes="56px" />
              <div className="grow">
                <div className="title ellipsis" style={{ fontSize: 15 }}>{r.item_title}</div>
                <div className="small muted ellipsis">{r.action[0].toUpperCase() + r.action.slice(1)} · {r.partner_name}</div>
              </div>
              <span className="mono-n tiny faint hide-m" style={{ width: 90 }}>{r.code}</span>
              <span className="tiny faint hide-m" style={{ width: 110, textAlign: 'right' }}>{r.status === 'completed' ? `+${r.points_awarded} pts · ${r.co2_kg} kg` : timeAgo(r.updated_at)}</span>
              <Status status={r.status} />
            </Link>
          </motion.div>
        ))}
      </div>
    </Page>
  );
}
