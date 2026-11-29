import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Clock, LocateFixed, MapPin, Navigation, Phone, Star } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp, useLive } from '../lib/store.jsx';
import { Meter, Page, PageHead, Photo, Switch, ease } from '../components/ui.jsx';

const TYPES = {
  recycling_center: { label: 'Recycling', color: '#7552C7' },
  repair_shop: { label: 'Repair', color: '#3B63D6' },
  charity: { label: 'Charity', color: '#D9576B' },
  second_hand: { label: 'Second-hand', color: '#D99A2B' },
  courier: { label: 'Courier', color: '#1F5D3E' },
};
const GREECE = [38.4, 23.6];

const dist = (a, b) => {
  const R = 6371, r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export default function MapPage() {
  const { meta, user, toast } = useApp();
  const el = useRef(null);
  const map = useRef(null);
  const cluster = useRef(null);
  const osmLayer = useRef(null);
  const osmCells = useRef(new Set());
  const markers = useRef(new Map());
  const [partners, setPartners] = useState([]);
  const [types, setTypes] = useState(new Set(Object.keys(TYPES)));
  const [sel, setSel] = useState(null);
  const [view, setView] = useState({ center: user.lat ? { lat: user.lat, lng: user.lng } : { lat: 37.98, lng: 23.73 }, bounds: null, zoom: 12 });
  const [osm, setOsm] = useState(false);
  const [osmState, setOsmState] = useState(null);
  const [ready, setReady] = useState(false);
  const [params] = useSearchParams();
  const deep = useRef(params.get('partner'));

  const load = () => api.get('/map/partners').then(setPartners).catch(() => {});
  useEffect(() => { load(); }, []);
  useLive(['request', 'partner'], () => load());

  // map + clustering
  useEffect(() => {
    let m;
    let cancelled = false;
    (async () => {
      window.L = L;
      await import('leaflet.markercluster');
      if (cancelled || !el.current) return;
      m = L.map(el.current, { zoomControl: false, scrollWheelZoom: true, minZoom: 6 }).setView(user.lat ? [user.lat, user.lng] : GREECE, user.lat ? 13 : 7);
      L.control.zoom({ position: 'bottomright' }).addTo(m);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'paper-tiles', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      cluster.current = L.markerClusterGroup({
        showCoverageOnHover: false, maxClusterRadius: 46, spiderfyOnMaxZoom: true,
        iconCreateFunction: (c) => { const n = c.getChildCount(); const s = n > 50 ? 52 : n > 10 ? 44 : 36; return L.divIcon({ html: `<div class="mcluster" style="width:${s}px;height:${s}px">${n}</div>`, className: '', iconSize: [s, s] }); },
      }).addTo(m);
      osmLayer.current = L.layerGroup();
      if (user.lat) L.marker([user.lat, user.lng], { icon: L.divIcon({ className: '', html: '<div class="mme"></div>', iconSize: [16, 16] }), interactive: false, keyboard: false }).addTo(m);
      const sync = () => { const c = m.getCenter(); setView({ center: { lat: c.lat, lng: c.lng }, bounds: m.getBounds(), zoom: m.getZoom() }); };
      m.on('moveend', sync);
      m.on('click', () => setSel(null));
      map.current = m;
      sync();
      setReady(true);
      setTimeout(() => m.invalidateSize(), 250);
    })();
    return () => { cancelled = true; m?.remove(); map.current = null; };
  }, [user]);

  // markers
  useEffect(() => {
    const g = cluster.current;
    if (!g || !ready) return;
    g.clearLayers();
    markers.current.clear();
    const list = partners.filter((p) => types.has(p.type)).map((p) => {
      const mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="mpin" data-id="${p.id}"><i style="background:${TYPES[p.type].color}"></i></div>`, iconSize: [22, 22] }), title: p.name, riseOnHover: true });
      mk.on('click', (e) => { L.DomEvent.stopPropagation(e); setSel(p.id); });
      markers.current.set(p.id, mk);
      return mk;
    });
    g.addLayers(list);
  }, [partners, types, ready]);

  // deep link: /map?partner=ID focuses that partner once the map and data are ready
  useEffect(() => {
    if (!ready || !deep.current || !partners.length || !markers.current.size) return;
    const p = partners.find((x) => String(x.id) === deep.current);
    deep.current = null;
    if (p) focus(p);
  }, [ready, partners]); // eslint-disable-line react-hooks/exhaustive-deps

  // selected styling
  useEffect(() => {
    document.querySelectorAll('.mpin.sel').forEach((n) => n.classList.remove('sel'));
    if (sel != null) document.querySelector(`.mpin[data-id="${sel}"]`)?.classList.add('sel');
  }, [sel, view]);

  // OSM open data for the current area
  useEffect(() => {
    const m = map.current;
    const g = osmLayer.current;
    if (!m || !g) return;
    if (!osm) { m.removeLayer(g); return; }
    g.addTo(m);
    if (view.zoom < 11) { setOsmState('zoom'); return; }
    const key = `${Math.floor(view.center.lat / 0.2)},${Math.floor(view.center.lng / 0.2)}`;
    if (osmCells.current.has(key)) { setOsmState('ok'); return; }
    osmCells.current.add(key);
    setOsmState('loading');
    api.get(`/map/osm?at=${view.center.lat.toFixed(3)},${view.center.lng.toFixed(3)}`).then((pts) => {
      pts.forEach((p) => L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: '<div class="mosm"></div>', iconSize: [9, 9] }), title: `${p.name}${p.materials.length ? ` · ${p.materials.slice(0, 5).join(', ')}` : ''}` }).addTo(g));
      setOsmState('ok');
    }).catch((e) => { osmCells.current.delete(key); setOsmState(null); toast({ kind: 'warning', title: 'OpenStreetMap is busy', body: e.message }); });
  }, [osm, view, toast]);

  const counts = useMemo(() => Object.fromEntries(Object.keys(TYPES).map((t) => [t, partners.filter((p) => p.type === t).length])), [partners]);
  const nearby = useMemo(() => {
    const vis = partners.filter((p) => types.has(p.type) && (!view.bounds || view.bounds.contains([p.lat, p.lng])));
    return vis.map((p) => ({ ...p, d: dist(view.center, p) })).sort((a, b) => a.d - b.d).slice(0, 60);
  }, [partners, types, view]);
  const selected = partners.find((p) => p.id === sel);
  const origin = user.lat ? { lat: user.lat, lng: user.lng } : null;

  const focus = (p) => { setSel(p.id); const m = map.current; if (!m) return; cluster.current?.zoomToShowLayer(markers.current.get(p.id), () => m.flyTo([p.lat, p.lng], Math.max(m.getZoom(), 15), { duration: 1.1 })); };
  const goPlace = (name) => { const p = meta?.places?.find((x) => x.name === name); if (p) { setSel(null); map.current?.flyTo([p.lat, p.lng], p.city === 'Athens' ? 14 : 13, { duration: 1.4 }); } };
  const toggle = (t) => setTypes((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n; });

  return (
    <Page>
      <PageHead label="Partner network" title={['Someone', <em key="e">nearby.</em>]} lead={partners.length ? `${partners.length} partners in ${new Set(partners.map((p) => p.city)).size} places across Greece, with live capacity.` : 'Repair cafés, charities, thrift stores, recyclers and couriers across Greece, with live capacity.'} />
      <div className="row wr" style={{ gap: 6, marginBottom: 14 }}>
        {Object.entries(TYPES).map(([t, s]) => (
          <button key={t} className={`tag btnlike ${types.has(t) ? 'on' : ''}`} onClick={() => toggle(t)} style={{ height: 32 }}>
            <i style={{ width: 8, height: 8, borderRadius: 8, background: s.color }} />{s.label}<span style={{ opacity: 0.6 }}>{counts[t]}</span>
          </button>
        ))}
        <label className="row small" style={{ gap: 8, marginLeft: 'auto' }}>
          <Switch on={osm} onChange={setOsm} label="Public recycling bins" /> Public bins (OSM){osm && osmState === 'loading' ? ' · loading…' : osm && osmState === 'zoom' ? ' · zoom in' : ''}
        </label>
      </div>
      <div className="mapshell">
        <div className="card mappanel">
          <AnimatePresence mode="popLayout" initial={false}>
            {selected ? (
              <motion.div key={`s${selected.id}`} className="stack s2 mp-detail" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.5, ease }} style={{ overflow: 'auto', minHeight: 0 }} data-lenis-prevent>
                <button className="link small" onClick={() => setSel(null)} style={{ alignSelf: 'flex-start' }}><ArrowLeft size={14} /> All nearby</button>
                <Photo src={selected.photo} ratio="16/10" alt={selected.name} w={700} sizes="380px" style={{ borderRadius: 14 }} />
                <div className="stack s0">
                  <span className="label row" style={{ gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: 8, background: TYPES[selected.type].color }} />{meta?.partnerTypes?.[selected.type]?.label} · demo partner</span>
                  <div className="h3" style={{ marginTop: 6 }}>{selected.name}</div>
                  <p className="small muted" style={{ marginTop: 6 }}>{selected.description}</p>
                </div>
                <div className="stack small" style={{ gap: 6 }}>
                  <span className="row" style={{ gap: 8 }}><MapPin size={15} /> {selected.address}</span>
                  <span className="row" style={{ gap: 8 }}><Clock size={15} /> {selected.hours}</span>
                  <span className="row" style={{ gap: 8 }}><Phone size={15} /> {selected.phone}</span>
                  <span className="row" style={{ gap: 8 }}><Star size={15} /> {selected.rating} rating{origin ? ` · ${dist(origin, selected).toFixed(1)} km from you` : ''}</span>
                </div>
                {selected.type !== 'courier' && (
                  <div className="stack" style={{ gap: 8 }}>
                    <div className="row between"><span className="label">Live capacity</span><span className="mono-n small">{selected.load}/{selected.capacity} · {selected.utilisation}%</span></div>
                    <Meter value={selected.utilisation / 100} color={selected.utilisation >= 85 ? '#C2410C' : selected.utilisation >= 60 ? '#D99A2B' : 'var(--leaf)'} />
                  </div>
                )}
                <div className="stack" style={{ gap: 8 }}>
                  <span className="label">Accepts</span>
                  <div className="row wr" style={{ gap: 5 }}>{selected.accepts.map((a) => <span key={a} className="tag">{meta?.categories?.[a]?.label}</span>)}</div>
                </div>
                <div className="row wr">
                  <a className="btn ink sm" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`}><Navigation size={15} /> Directions</a>
                  {user.role === 'citizen' && <Link to="/scan" className="btn ghost sm">Bring an item</Link>}
                </div>
              </motion.div>
            ) : (
              <motion.div key="list" className="stack" style={{ minHeight: 0, flex: 1, display: 'flex' }} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.5, ease }}>
                <div className="row" style={{ gap: 8 }}>
                  <select className="select" defaultValue="" onChange={(e) => goPlace(e.target.value)} aria-label="Jump to a place">
                    <option value="" disabled>Jump to a city…</option>
                    {(meta?.places || []).map((p) => <option key={p.name} value={p.name}>{p.label}</option>)}
                  </select>
                  {origin && <button className="icon-btn" style={{ borderRadius: 12, width: 50, height: 50, flex: '0 0 50px' }} title="Back to my area" aria-label="Back to my area" onClick={() => map.current?.flyTo([origin.lat, origin.lng], 14, { duration: 1.2 })}><LocateFixed size={18} /></button>}
                </div>
                <div className="row between"><span className="label">{nearby.length ? `${nearby.length} in view` : 'Zoom or pan the map'}</span><span className="label">by distance</span></div>
                <div className="scroll" data-lenis-prevent>
                  <div className="list">
                    {nearby.map((p) => (
                      <button key={p.id} className="list-row" onClick={() => focus(p)}>
                        <Photo src={p.photo} className="thumb" alt="" w={140} sizes="56px" />
                        <span className="grow">
                          <span className="title ellipsis" style={{ display: 'block', fontSize: 14.5 }}>{p.name}</span>
                          <span className="small muted row" style={{ gap: 6 }}><i style={{ width: 7, height: 7, borderRadius: 7, background: TYPES[p.type].color }} />{TYPES[p.type].label} · {p.d.toFixed(1)} km</span>
                          {p.type !== 'courier' && <span style={{ display: 'block', marginTop: 6 }}><Meter value={p.utilisation / 100} color={p.utilisation >= 85 ? '#C2410C' : undefined} /></span>}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="mapbox" data-lenis-prevent><div ref={el} style={{ position: 'absolute', inset: 0 }} /></div>
      </div>
    </Page>
  );
}
