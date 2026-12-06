import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CodeXml, Gauge, House, LogOut, Map, Package, Recycle, ScanLine, Shield, ShoppingBag, Sprout, Building2 } from 'lucide-react';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { timeAgo } from '../lib/util.js';
import { Avatar, Count, Wordmark, Mark, ease } from './ui.jsx';

const NAV = {
  citizen: [
    { to: '/home', label: 'Today', icon: House },
    { to: '/scan', label: 'Scan', icon: ScanLine },
    { to: '/recycle', label: 'Recycle', icon: Recycle },
    { to: '/requests', label: 'My items', short: 'Items', icon: Package },
    { to: '/marketplace', label: 'Market', icon: ShoppingBag },
    { to: '/map', label: 'Map', icon: Map },
    { to: '/impact', label: 'Impact', icon: Sprout },
  ],
  partner: [
    { to: '/partner', label: 'Partner portal', short: 'Portal', icon: Building2 },
    { to: '/map', label: 'Network', icon: Map },
    { to: '/developers', label: 'API', icon: CodeXml },
  ],
  admin: [
    { to: '/admin', label: 'Command centre', short: 'Console', icon: Gauge },
    { to: '/map', label: 'Network', icon: Map },
    { to: '/marketplace', label: 'Market', icon: ShoppingBag },
    { to: '/developers', label: 'API', icon: CodeXml },
  ],
};
const MOBILE = {
  citizen: [NAV.citizen[0], NAV.citizen[2], 'scan', NAV.citizen[3], NAV.citizen[4]],
  partner: [NAV.partner[0], NAV.partner[1], NAV.partner[2], { to: '/privacy', label: 'Account', icon: Shield }],
  admin: [NAV.admin[0], NAV.admin[1], NAV.admin[3], { to: '/privacy', label: 'Account', icon: Shield }],
};

export default function Layout({ children }) {
  const { user, balance, live } = useApp();
  const nav = NAV[user.role] || NAV.citizen;
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link to="/" aria-label="RecyclingHub home"><Wordmark /></Link>
          <nav className="nav" aria-label="Primary">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'active' : '')}>
                {({ isActive }) => (<>{n.label}{isActive && <motion.span layoutId="nav-under" className="under" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}</>)}
              </NavLink>
            ))}
          </nav>
          <div className="row" style={{ marginLeft: 'auto', gap: 8 }}>
            <span className="hide-m label row" style={{ gap: 6 }} title="Real-time connection"><span className="dot-live" style={live ? undefined : { background: 'var(--ink-3)', animation: 'none' }} />{live ? 'Live' : '…'}</span>
            {user.role === 'citizen' && balance != null && (
              <Link to="/impact" className="seeds" title="Your points">
                <motion.span key={balance} className="n" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5, ease }}><Count value={balance} duration={0.9} /></motion.span>
                <span className="label hide-m" style={{ color: 'var(--ink-2)' }}>pts</span>
              </Link>
            )}
            <Notifications />
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="main"><div className="wrap">{children}</div></main>
      <nav className="bottom-nav" aria-label="Primary mobile">
        {(MOBILE[user.role] || MOBILE.citizen).map((n) => n === 'scan' ? (
          <Link key="scan" to="/scan" className="fab" aria-label="Scan an item"><ScanLine size={24} /></Link>
        ) : (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'active' : '')}>
            {({ isActive }) => (<>{isActive && <motion.span layoutId="bnav" className="bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}<n.icon size={20} /><span>{n.short || n.label}</span></>)}
          </NavLink>
        ))}
      </nav>
    </>
  );
}

function useOutside(open, setOpen) {
  const ref = useRef(null);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname, setOpen]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open, setOpen]);
  return ref;
}

function UserMenu() {
  const { user, logout } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, setOpen);
  const navigate = useNavigate();
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button onClick={() => setOpen((o) => !o)} aria-label="Account menu" style={{ borderRadius: '50%', display: 'block' }}><Avatar name={user.name} hue={user.avatar_hue} size={40} /></button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.25, ease }}>
            <div style={{ padding: '10px 12px 12px' }}>
              <div style={{ fontWeight: 600 }}>{user.name}</div>
              <div className="tiny faint">{user.role === 'admin' ? 'Ecosystem operator' : user.role === 'partner' ? 'Partner' : user.district}{user.is_demo ? ' · demo' : ''}</div>
            </div>
            <div className="hair" style={{ margin: '0 4px 6px' }} />
            <Link to="/privacy"><Shield size={16} /> Privacy &amp; security <span className={`tag ${user.mfa_enabled ? 'leaf' : ''}`} style={{ marginLeft: 'auto', height: 20 }}>{user.mfa_enabled ? '2FA on' : '2FA off'}</span></Link>
            {user.role !== 'citizen' && <Link to="/developers"><CodeXml size={16} /> API &amp; integrations</Link>}
            <button onClick={async () => { await logout(); navigate('/'); }}><LogOut size={16} /> Sign out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Notifications() {
  const { unread, setUnread, subscribe } = useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [bump, setBump] = useState(0);
  const ref = useOutside(open, setOpen);
  const navigate = useNavigate();
  useEffect(() => subscribe((t) => { if (t === 'notification') setBump((b) => b + 1); }), [subscribe]);
  useEffect(() => { if (open) api.get('/notifications').then(setItems).catch(() => {}); }, [open]);
  const markRead = async () => { await api.post('/notifications/read'); setUnread(0); setItems((x) => x.map((i) => ({ ...i, read: 1 }))); };
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <motion.button key={bump} className="icon-btn" aria-label="Notifications" onClick={() => setOpen((o) => !o)} animate={bump ? { rotate: [0, -14, 12, -8, 4, 0] } : {}} transition={{ duration: 0.6 }}>
        <Bell size={18} />{unread > 0 && <span className="dot" />}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div className="popover" data-lenis-prevent initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease }}>
            <div className="row between" style={{ padding: '10px 0' }}>
              <span className="h3" style={{ fontSize: 22 }}>Notifications</span>
              {unread > 0 && <button className="link small" onClick={markRead}>Mark all read</button>}
            </div>
            {items.length === 0 && <p className="small faint" style={{ padding: '8px 0 16px' }}>You’re all caught up.</p>}
            <div className="list">
              {items.map((n) => (
                <button key={n.id} className="list-row" style={{ alignItems: 'flex-start' }} onClick={() => n.link && navigate(n.link)}>
                  <span style={{ width: 7, height: 7, marginTop: 8, borderRadius: 7, flex: '0 0 7px', background: n.read ? 'var(--paper-2)' : 'var(--signal)' }} />
                  <span className="grow">
                    <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>{n.title}</span>
                    {n.body && <span className="small muted" style={{ display: 'block' }}>{n.body}</span>}
                    <span className="label" style={{ display: 'block', marginTop: 4 }}>{timeAgo(n.at)}</span>
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export { Mark };
