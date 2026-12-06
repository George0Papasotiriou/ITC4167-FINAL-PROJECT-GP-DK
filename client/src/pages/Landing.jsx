import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useMotionValue, useScroll, useSpring, useTransform } from 'framer-motion';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { SCENE_PHOTOS } from '../../../shared/photos.js';
import { Count, Lines, Photo, Reveal, Wordmark, ease } from '../components/ui.jsx';
import { homeFor } from '../App.jsx';

const PASSPORTS = [
  { id: 'photo-1505740420928-5e560c06d30e', code: 'RH-22CC0E', title: 'Wireless headphones', from: 'Pangrati, Athens', life: 'Repaired', where: 'Repair Café Exarchia', pts: 86, co2: '20.4' },
  { id: 'photo-1586023492125-27b2c045efd7', code: 'RH-7A1F09', title: 'Mustard armchair', from: 'Koukaki, Athens', life: 'Sold', where: 'Marketplace · €45', pts: 65, co2: '37.5' },
  { id: 'photo-1611312449408-fcece27cdbb7', code: 'RH-B04D2E', title: 'Denim jacket', from: 'Kypseli, Athens', life: 'Donated', where: 'Heart of Athens Charity', pts: 68, co2: '9.0' },
];

const MARQUEE = [
  ['photo-1507473885765-e6ed057f782c', 'Desk lamp', 'Sold · Pangrati'],
  ['photo-1523740856324-f2ce89135981', 'Beach cruiser', 'Repaired · Koukaki'],
  ['photo-1587654780291-39c9404d746b', 'LEGO bricks', 'Donated · Plaka'],
  ['photo-1616118132534-381148898bb4', 'PET bottles', 'Recycled · Gazi'],
  ['photo-1573866926487-a1865558a9cf', 'Chesterfield sofa', 'Swapped · Exarchia'],
  ['photo-1669801158950-f663cf15298c', 'Vinyl records', 'Sold · Psyrri'],
  ['photo-1592156328697-079f6ee0cfa5', 'Frying pan', 'Donated · Kolonaki'],
  ['photo-1618384887929-16ec33fab9ef', 'Keyboard', 'Repaired · Ampelokipoi'],
  ['photo-1645871317023-00ca188755de', 'Glass jars', 'Reused · Neos Kosmos'],
  ['photo-1560209617-059c0bd661ba', 'Old phones', 'Recycled · Kypseli'],
];

const STEPS = [
  { k: '01', t: 'Snap it, or skip the photo.', b: 'Photograph bulky or valuable things: electronics, appliances, furniture, clothes, books. Bottles, cans, glass, paper and batteries need no photo; you get a QR drop-off pass instead.', id: 'photo-1560209617-059c0bd661ba', tag: 'Scanning…' },
  { k: '02', t: 'AI suggests, you confirm.', b: 'Vision AI suggests what the item is. Three quick questions (does it work, how worn, anything missing?) set its condition, because a photo can’t tell.', id: 'photo-1517420704952-d9f39e95b43e', tag: 'Small electronics · Works partly' },
  { k: '03', t: 'It finds the best next life.', b: 'Five options scored against the EU waste hierarchy, with the reasons shown. Repair beats recycle whenever it can.', id: 'photo-1550041473-d296a3a8a18a', tag: 'Repair · 80/100' },
  { k: '04', t: 'Someone nearby takes it.', b: 'The closest partner with free capacity gets the request live: a repair café, charity, thrift store, recycler or courier.', id: 'photo-1745407863651-e7c49ef1c8df', tag: 'Courier · tomorrow 09:00' },
  { k: '05', t: 'A partner verifies it.', b: 'Points land only when a partner scans your QR pass, a recycling centre records the weight, or a buyer gives you their hand-over code. No verification, no points.', id: 'photo-1604072374690-0e7d7bddd54e', tag: 'QR scanned · 3.2 kg · +31 pts' },
];

const LIVES = [
  ['Repair', 'Fix it with a local repair café or workshop.', 'photo-1675798227643-da319f8ee8f7'],
  ['Donate', 'Give it to a charity that needs exactly that.', 'photo-1604072374690-0e7d7bddd54e'],
  ['Sell', 'List it for neighbours, with an escrow checkout.', 'photo-1520006403909-838d6b92c22e'],
  ['Swap', 'Trade it for something you’ll actually use.', 'photo-1573866926487-a1865558a9cf'],
  ['Recycle', 'When nothing else works, recover the material properly.', 'photo-1777537915230-be1d2ab6a63f'],
];

export default function Landing() {
  const { user, setUser, toast } = useApp();
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [partners, setPartners] = useState([]);
  const [busy, setBusy] = useState(null);
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    api.get('/v1/open/stats').then(setStats).catch(() => {});
    api.get('/map/partners').then(setPartners).catch(() => {});
    const onScroll = () => setSolid(window.scrollY > 30);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const demo = async (role) => {
    setBusy(role);
    try { const { user: u } = await api.post('/auth/demo', { role }); setUser(u); navigate(homeFor(u)); } catch (e) { toast({ kind: 'error', title: 'Could not open the demo', body: e.message }); } finally { setBusy(null); }
  };
  const neighbourhoods = useMemo(() => new Set(partners.map((p) => p.district)).size, [partners]);

  return (
    <div>
      <nav className={`land-nav ${solid ? 'solid' : ''}`}>
        <div className="wrap">
          <Link to="/"><Wordmark /></Link>
          <div className="row hide-m" style={{ gap: 26 }}>
            <a href="#how" className="link small">How it works</a>
            <a href="#pilot" className="link small">Athens pilot</a>
            <a href="#partners" className="link small">For partners</a>
            <a href="#demo" className="link small">Live demo</a>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {user ? <Link to={homeFor(user)} className="btn ink sm">Open app <ArrowRight size={16} className="arrow" /></Link> : (<>
              <Link to="/login" className="btn ghost sm hide-m">Sign in</Link>
              <Link to="/register" className="btn ink sm">Get started <ArrowRight size={16} className="arrow" /></Link>
            </>)}
          </div>
        </div>
      </nav>

      <header className="hero wrap">
        <motion.div className="label" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} style={{ marginBottom: 26 }}>
          Pilot · Municipality of Athens · 2026
        </motion.div>
        <div className="hero-grid">
          <div>
            <Lines className="display" lines={['Every thing', 'deserves a', <em key="e" className="signal">second life.</em>]} delay={0.1} />
            <motion.p className="muted" style={{ fontSize: 'clamp(17px, 1.6vw, 20px)', maxWidth: 540, margin: '30px 0 34px' }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.65, duration: 0.9, ease }}>
              Photograph the bulky or valuable things you no longer need, or grab a QR pass for your recycling. RecyclingHub finds the best next life nearby, and you earn points only when a partner verifies the hand-over.
            </motion.p>
            <motion.div className="row wr" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8, duration: 0.8, ease }}>
              <a href="#demo" className="btn signal lg">Try the live demo <ArrowRight size={18} className="arrow" /></a>
              <Link to="/register" className="btn ghost lg">Create an account</Link>
            </motion.div>
          </div>
          <HeroPassport />
        </div>
      </header>

      <section aria-label="Recent second lives" style={{ padding: '20px 0 10px' }}>
        <div className="marquee">
          <div className="marquee-track">
            {[...MARQUEE, ...MARQUEE].map(([id, t, l], i) => (
              <div key={i} className="mq-card zoom-host">
                <Photo src={id} ratio="3/4" alt={t} w={500} sizes="220px" style={{ borderRadius: 14 }} />
                <div className="row between" style={{ marginTop: 10 }}><span className="small" style={{ fontWeight: 600 }}>{t}</span><span className="label">{l}</span></div>
              </div>
            ))}
          </div>
        </div>
        <p className="wrap label" style={{ marginTop: 10 }}>Illustrative examples · photos via Unsplash</p>
      </section>

      <section id="how" className="wrap" style={{ padding: '110px clamp(16px,3.4vw,40px) 40px' }}>
        <div className="row between top wr" style={{ marginBottom: 30 }}>
          <span className="label">(01) How it works</span>
          <Lines as="h2" className="h1" lines={['Five steps from', <em key="e">clutter</em>, 'to verified impact.']} inView />
        </div>
        <Story />
      </section>

      <section className="wrap" style={{ padding: '110px clamp(16px,3.4vw,40px)' }}>
        <div className="row between top wr" style={{ marginBottom: 34 }}>
          <span className="label">(02) The five lives</span>
          <Reveal><p className="muted" style={{ maxWidth: 420 }}>Ranked by the EU waste hierarchy (Directive 2008/98/EC). The higher it lands, the more it’s worth to you and to the planet.</p></Reveal>
        </div>
        <Lives />
      </section>

      <section id="pilot" className="wrap" style={{ padding: '60px clamp(16px,3.4vw,40px) 110px' }}>
        <div className="split" style={{ alignItems: 'center', gap: 50 }}>
          <div className="stack s3">
            <span className="label">(03) Athens pilot</span>
            <Lines as="h2" className="h1" lines={['One city first.', 'Done properly,', <em key="e">then the next.</em>]} inView />
            <Reveal><p className="muted" style={{ maxWidth: 470 }}>We start in the Municipality of Athens: {neighbourhoods || 'ten'} neighbourhoods, {partners.length || 'a dozen'} partners and one operator desk. The pilot tests verification, partner workload and real demand before RecyclingHub grows. People outside the pilot can join the waitlist.</p></Reveal>
            <div className="ledger" style={{ gridAutoColumns: 'minmax(0,1fr)' }}>
              <div><span className="label">Partners</span><span className="num"><Count value={partners.length} /></span></div>
              <div><span className="label">Neighbourhoods</span><span className="num"><Count value={neighbourhoods} /></span></div>
              <div><span className="label">kg CO₂e saved</span><span className="num"><Count value={stats?.co2_kg || 0} /></span></div>
            </div>
            <Reveal>
              <div className="stack" style={{ gap: 6 }}>
                {[['Phase 1 · now', 'Municipality of Athens pilot: citizens, partner portal, verified rewards'], ['Phase 2', 'Neighbouring municipalities (Kallithea, Zografou, Piraeus)'], ['Phase 3', 'Thessaloniki, Patras and Heraklion, using the pilot’s results']].map(([p, t], i) => (
                  <div key={p} className="row" style={{ gap: 12 }}><span className={`tag ${i === 0 ? 'signal' : ''}`} style={{ minWidth: 92, justifyContent: 'center' }}>{p}</span><span className="small muted">{t}</span></div>
                ))}
              </div>
            </Reveal>
          </div>
          <PilotDots partners={partners} />
        </div>
      </section>

      <section id="partners" className="wrap" style={{ padding: '30px clamp(16px,3.4vw,40px) 110px' }}>
        <div className="row between top wr" style={{ marginBottom: 30 }}>
          <span className="label">(04) For partners</span>
          <Lines as="h2" className="h1" lines={['A portal for the', <em key="e">people who do the work.</em>]} inView />
        </div>
        <div className="grid g4">
          {[
            ['Scan & verify', 'Scan the citizen’s QR pass or type its code. Points are credited only at this moment.'],
            ['Weigh it', 'Recycling centres record the weight received; points follow the scale, within plausible limits.'],
            ['Manage capacity', 'Set weekly capacity and accepted categories. Full partners stop receiving matches.'],
            ['Plan ahead', 'A 7-day volume forecast, live inbox and a REST API with keys for your own systems.'],
          ].map(([t, b], i) => (
            <Reveal key={t} delay={i * 0.06}>
              <div className="card" style={{ height: '100%' }}><span className="mono-n" style={{ color: 'var(--signal)' }}>0{i + 1}</span><div className="h3" style={{ margin: '8px 0 6px' }}>{t}</div><p className="small muted">{b}</p></div>
            </Reveal>
          ))}
        </div>
        <p className="small faint" style={{ marginTop: 16 }}>Try it: open the <button className="link" onClick={() => demo('partner')} disabled={!!busy}>recycling-centre portal</button> and verify the demo citizen’s pending drop-off pass.</p>
      </section>

      <section id="demo" className="wrap" style={{ padding: '40px clamp(16px,3.4vw,40px) 120px' }}>
        <div className="row between top wr" style={{ marginBottom: 30 }}>
          <span className="label">(05) Live demo</span>
          <Lines as="h2" className="h1" lines={['Step into', <em key="e">any role.</em>]} inView />
        </div>
        <div className="grid g4">
          {[
            ['citizen', 'Citizen', 'Alex · Pangrati, Athens', 'Scan bulky items, get recycling passes, trade. Earn points for verified actions.', 'photo-1567113463300-102a7eb3cb26'],
            ['partner', 'Recycling centre portal', 'Athens Central Recycling', 'Scan passes, record weights, manage capacity, read the forecast.', 'photo-1611284446314-60a58ac0deb9'],
            ['repair', 'Repair café portal', 'ReFix Repair Café', 'Accept repairs, verify drop-offs, complete jobs.', 'photo-1550041473-d296a3a8a18a'],
            ['admin', 'City operator', 'Eco Operations Desk', 'Pilot KPIs, anti-gaming alerts, audit trail and integration health.', 'photo-1602769247692-126fdf1f1da6'],
          ].map(([role, t, who, body, id], i) => (
            <Reveal key={role} delay={i * 0.07}>
              <button className="card pad0 lift zoom-host" onClick={() => demo(role)} disabled={!!busy} style={{ width: '100%', textAlign: 'left', display: 'block' }}>
                <Photo src={id} ratio="4/3" alt="" w={600} sizes="(max-width: 760px) 100vw, 25vw" />
                <div style={{ padding: 18 }} className="stack s0">
                  <div className="row between"><span className="h3">{t}</span>{busy === role ? <span className="tag signal">Opening…</span> : <ArrowUpRight size={20} />}</div>
                  <span className="label">{who}</span>
                  <p className="small muted" style={{ marginTop: 8 }}>{body}</p>
                </div>
              </button>
            </Reveal>
          ))}
        </div>
        <p className="small faint" style={{ marginTop: 18 }}>Also: <button className="link" onClick={() => demo('courier')} disabled={!!busy}>{busy === 'courier' ? 'Opening…' : 'Courier (GreenWheels Collections)'}</button>. Tip: open two roles in two browsers and watch a request travel between them in real time.</p>
      </section>

      <section className="card ink" style={{ borderRadius: 0, padding: '90px 0' }}>
        <div className="wrap stack s3" style={{ alignItems: 'flex-start' }}>
          <Lines as="h2" className="display" lines={['Don’t throw it away.', <em key="e" style={{ color: 'var(--signal)' }}>Pass it on.</em>]} inView />
          <div className="row wr">
            <Link to="/register" className="btn light lg">Create your passport <ArrowRight size={18} className="arrow" /></Link>
            <a href="#demo" className="btn lg" style={{ boxShadow: 'inset 0 0 0 1px rgba(246,242,234,.3)', color: 'var(--paper-hi)' }}>Explore the demo</a>
          </div>
        </div>
      </section>

      <footer className="foot">
        <div className="wrap row between wr" style={{ gap: 20 }}>
          <Wordmark size={20} />
          <span className="small faint"><span style={{ color: 'var(--ink)', fontWeight: 600 }}>George Papasotiriou · Dimitris Kayalis</span> · ITC 4162 Digital Transformation prototype · Partners are fictional demo data · Payments are simulated</span>
          <span className="small faint">Photos <a className="link" href="https://unsplash.com" target="_blank" rel="noreferrer">Unsplash</a> · Map © <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></span>
        </div>
      </footer>
    </div>
  );
}

function HeroPassport() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % PASSPORTS.length), 4800); return () => clearInterval(t); }, []);
  const p = PASSPORTS[i];
  return (
    <motion.div initial={{ opacity: 0, y: 40, rotate: 3 }} animate={{ opacity: 1, y: 0, rotate: -1.5 }} transition={{ duration: 1.2, ease, delay: 0.35 }} style={{ position: 'relative', maxWidth: 440, justifySelf: 'end', width: '100%' }}>
      <div className="passport" style={{ padding: 14 }}>
        <span className="hole" />
        <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden' }}>
          <AnimatePresence initial={false}>
            <motion.div key={p.id} initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease }} style={{ position: 'absolute', inset: 0 }}>
              <Photo src={p.id} alt={p.title} eager w={900} sizes="440px" style={{ position: 'absolute', inset: 0 }} />
            </motion.div>
          </AnimatePresence>
          <div style={{ aspectRatio: '4/3.6' }} />
        </div>
        <div style={{ padding: '18px 8px 6px' }}>
          <div className="row between"><span className="label">Material passport</span><span className="mono-n small">{p.code}</span></div>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={p.code} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.6, ease }}>
              <div className="h3" style={{ margin: '10px 0 4px' }}>{p.title}</div>
              <div className="small faint">From {p.from}</div>
            </motion.div>
          </AnimatePresence>
          <div className="perf" style={{ margin: '18px -22px' }} />
          <div className="row between">
            <div className="stack s0"><span className="label">Next life</span><span style={{ fontWeight: 600 }}>{p.where}</span></div>
            <div className="stack s0" style={{ textAlign: 'right' }}><span className="label">Impact</span><span className="mono-n small">+{p.pts} pts · {p.co2} kg</span></div>
          </div>
        </div>
      </div>
      <motion.div key={p.life} className="stamp hero-stamp" style={{ position: 'absolute', right: -18, top: '46%', color: p.life === 'Donated' ? 'var(--rose)' : p.life === 'Sold' ? 'var(--sun)' : 'var(--leaf)' }}
          initial={{ opacity: 0, scale: 1.8, rotate: -30 }} animate={{ opacity: 1, scale: 1, rotate: -14 }} transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.5 }}>
          <span>Verified<b>{p.life}</b>2026</span>
      </motion.div>
    </motion.div>
  );
}

function Story() {
  const ref = useRef(null);
  const steps = useRef([]);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start center', 'end center'] });
  // the active step is whichever text block sits closest to the middle of the screen
  useEffect(() => scrollYProgress.on('change', () => {
    const mid = window.innerHeight / 2;
    let best = 0, bd = Infinity;
    steps.current.forEach((el, i) => { if (!el) return; const r = el.getBoundingClientRect(); const d = Math.abs(r.top + r.height / 2 - mid); if (d < bd) { bd = d; best = i; } });
    setActive(best);
  }), [scrollYProgress]);
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  // the card follows the reader: a gentle downward drift across the section, eased by a spring
  const drift = useSpring(useTransform(scrollYProgress, [0, 1], [-18, 18]), { stiffness: 60, damping: 20 });
  const goTo = (i) => {
    const el = steps.current[i];
    if (!el) return;
    if (window.__lenis) window.__lenis.scrollTo(el, { offset: -(window.innerHeight / 2 - el.offsetHeight / 2), duration: 1.2 });
    else el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  return (
    <div ref={ref} className="story">
      <div className="story-sticky">
        <motion.div className="passport" style={{ height: '100%', padding: 12, y: drift }} animate={{ rotate: active % 2 ? 0.6 : -0.6 }} transition={{ type: 'spring', stiffness: 80, damping: 18 }}>
          <span className="hole" />
          <div style={{ position: 'relative', height: 'calc(100% - 56px)', borderRadius: 12, overflow: 'hidden' }}>
            <AnimatePresence initial={false}>
              <motion.div key={STEPS[active].id} style={{ position: 'absolute', inset: 0 }} initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9, ease }}>
                <Photo src={STEPS[active].id} alt="" w={1000} style={{ position: 'absolute', inset: 0 }} />
              </motion.div>
            </AnimatePresence>
            {active === 0 && <motion.div className="scanline" initial={{ top: '0%' }} animate={{ top: ['5%', '92%', '5%'] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} />}
            <motion.span key={active} className="tag" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} style={{ position: 'absolute', left: 14, bottom: 14, zIndex: 3, background: 'rgba(251,249,244,.95)' }}>{STEPS[active].tag}</motion.span>
          </div>
          <div className="row between" style={{ height: 56, padding: '0 6px', gap: 14 }}>
            <span className="mono-n small" style={{ flex: '0 0 auto' }}>Step <motion.span key={active} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'inline-block' }}>{STEPS[active].k}</motion.span> / 05</span>
            <div className="story-rail" role="tablist" aria-label="Steps">
              {STEPS.map((s, i) => (
                <button key={s.k} role="tab" aria-selected={i === active} aria-label={`Step ${s.k}: ${s.t}`} onClick={() => goTo(i)} className={i <= active ? 'on' : ''}>
                  {i === active && <motion.span layoutId="rail-dot" className="dot" transition={{ type: 'spring', stiffness: 300, damping: 28 }} />}
                  <span className="n">{s.k}</span>
                </button>
              ))}
              <div className="track"><motion.div style={{ scaleX: progress, transformOrigin: 'left' }} /></div>
            </div>
          </div>
        </motion.div>
      </div>
      <div>
        {STEPS.map((s, i) => (
          <motion.div key={s.k} ref={(el) => (steps.current[i] = el)} className="story-step" animate={{ opacity: i === active ? 1 : 0.28, x: i === active ? 0 : 6 }} transition={{ duration: 0.6, ease }}>
            <span className="mono-n" style={{ color: 'var(--signal)' }}>{s.k}</span>
            <h3 className="h2">{s.t}</h3>
            <p className="muted" style={{ maxWidth: 460, fontSize: 17 }}>{s.b}</p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function Lives() {
  const [hover, setHover] = useState(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 220, damping: 26 });
  const sy = useSpring(y, { stiffness: 220, damping: 26 });
  const rot = useTransform(sx, [0, 1600], [-6, 6]);
  return (
    <div className="lives" onMouseMove={(e) => { x.set(e.clientX + 24); y.set(e.clientY - 150); }} onMouseLeave={() => setHover(null)}>
      {LIVES.map(([w, d, id], i) => (
        <Reveal key={w} delay={i * 0.05}>
          <div className="life" onMouseEnter={() => setHover(i)}>
            <span className="mono-n faint">0{i + 1}</span>
            <span className="w">{w}</span>
            <span className="muted small desc" style={{ maxWidth: 260 }}>{d}</span>
          </div>
        </Reveal>
      ))}
      <AnimatePresence>
        {hover != null && (
          <motion.div className="floating-photo hide-m" style={{ x: sx, y: sy, rotate: rot }} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} transition={{ duration: 0.35, ease }}>
            <AnimatePresence initial={false}>
              <motion.div key={hover} style={{ position: 'absolute', inset: 0 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
                <Photo src={LIVES[hover][2]} alt="" w={520} sizes="260px" style={{ position: 'absolute', inset: 0 }} eager />
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The pilot area drawn only with partner dots (equirectangular, cos-corrected). */
function PilotDots({ partners }) {
  const W = 500, H = 470;
  const box = { minLat: 37.950, maxLat: 38.010, minLng: 23.700, maxLng: 23.775 };
  const k = Math.cos((37.98 * Math.PI) / 180);
  const sx = W / ((box.maxLng - box.minLng) * k);
  const sy = H / (box.maxLat - box.minLat);
  const s = Math.min(sx, sy);
  const proj = (lat, lng) => [((lng - box.minLng) * k) * s, (box.maxLat - lat) * s];
  const placed = partners.map((p) => ({ ...p, xy: proj(p.lat, p.lng) }));
  const labels = [['Kypseli', 38.000, 23.740], ['Exarchia', 37.987, 23.733], ['Gazi', 37.978, 23.712], ['Pangrati', 37.968, 23.747], ['Koukaki', 37.965, 23.725], ['Neos Kosmos', 37.958, 23.731], ['Ampelokipoi', 37.988, 23.760]];
  const COLORS = { recycling_center: '#7552C7', repair_shop: '#3B63D6', charity: '#D9576B', second_hand: '#D99A2B', courier: '#1F5D3E' };
  return (
    <div className="card" style={{ padding: 18, background: 'var(--paper-hi)' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Map of pilot partners in the Municipality of Athens">
        {Array.from({ length: 8 }).map((_, i) => <line key={i} x1="0" x2={W} y1={(i + 1) * (H / 9)} y2={(i + 1) * (H / 9)} stroke="rgba(21,20,15,.06)" />)}
        {placed.map((p, i) => (
          <motion.circle key={p.id} cx={p.xy[0]} cy={p.xy[1]} r={7} fill={COLORS[p.type] || '#15140F'}
            initial={{ opacity: 0, scale: 0 }} whileInView={{ opacity: 0.9, scale: 1 }} viewport={{ once: true }} transition={{ delay: 0.2 + (i % 60) * 0.015, duration: 0.6, ease }} />
        ))}
        {labels.map(([n, la, lo]) => {
          const [x, y] = proj(la, lo);
          const left = x > W - 110;
          return <g key={n}><line x1={x} y1={y} x2={left ? x - 16 : x + 16} y2={y - 16} stroke="#15140F" strokeWidth="0.8" /><text x={left ? x - 19 : x + 19} y={y - 18} textAnchor={left ? 'end' : 'start'} fontFamily="JetBrains Mono, monospace" fontSize="10.5" letterSpacing=".06em" fill="#15140F">{n.toUpperCase()}</text></g>;
        })}
      </svg>
      <div className="row wr" style={{ gap: 14, marginTop: 8 }}>
        {[['Recycling', '#7552C7'], ['Repair', '#3B63D6'], ['Charity', '#D9576B'], ['Second-hand', '#D99A2B'], ['Courier', '#1F5D3E']].map(([l, c]) => <span key={l} className="row label" style={{ gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: 8, background: c }} />{l}</span>)}
      </div>
    </div>
  );
}

export { SCENE_PHOTOS };
