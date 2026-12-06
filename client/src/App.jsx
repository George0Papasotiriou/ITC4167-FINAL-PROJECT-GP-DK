import { cloneElement, lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useOutlet } from 'react-router-dom';
import { useApp } from './lib/store.jsx';
import Layout from './components/Layout.jsx';
import { SkeletonPage, Toasts } from './components/ui.jsx';
import Landing from './pages/Landing.jsx';
import Auth from './pages/Auth.jsx';
import { initSmoothScroll } from './lib/fx.js';

const Home = lazy(() => import('./pages/Home.jsx'));
const Scan = lazy(() => import('./pages/Scan.jsx'));
const Recycle = lazy(() => import('./pages/Recycle.jsx'));
const Requests = lazy(() => import('./pages/Requests.jsx'));
const RequestDetail = lazy(() => import('./pages/RequestDetail.jsx'));
const Marketplace = lazy(() => import('./pages/Marketplace.jsx'));
const MapPage = lazy(() => import('./pages/MapPage.jsx'));
const Impact = lazy(() => import('./pages/Impact.jsx'));
const Privacy = lazy(() => import('./pages/Privacy.jsx'));
const Partner = lazy(() => import('./pages/Partner.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const Developers = lazy(() => import('./pages/Developers.jsx'));

export const homeFor = (u) => (u?.role === 'partner' ? '/partner' : u?.role === 'admin' ? '/admin' : '/home');


/** Persistent app shell; only the page content transitions. */
function Protected() {
  const { user } = useApp();
  const loc = useLocation();
  const outlet = useOutlet();
  if (user === undefined) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return (
    <Layout>
      <Suspense fallback={<SkeletonPage />}>
        {outlet && cloneElement(outlet, { key: loc.pathname })}
      </Suspense>
    </Layout>
  );
}

function Role({ roles, children }) {
  const { user } = useApp();
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return children;
}

const PREFETCH = {
  citizen: [() => import('./pages/Home.jsx'), () => import('./pages/Scan.jsx'), () => import('./pages/Recycle.jsx'), () => import('./pages/Requests.jsx'), () => import('./pages/RequestDetail.jsx'), () => import('./pages/Marketplace.jsx'), () => import('./pages/Impact.jsx'), () => import('./pages/MapPage.jsx'), () => import('./pages/Privacy.jsx')],
  partner: [() => import('./pages/Partner.jsx'), () => import('./pages/MapPage.jsx'), () => import('./pages/Developers.jsx'), () => import('./pages/Privacy.jsx')],
  admin: [() => import('./pages/Admin.jsx'), () => import('./pages/MapPage.jsx'), () => import('./pages/Marketplace.jsx'), () => import('./pages/Developers.jsx')],
};

export default function App() {
  const { user } = useApp();
  const { pathname } = useLocation();
  useEffect(() => { initSmoothScroll(); }, []);
  useEffect(() => { if (window.__lenis) window.__lenis.scrollTo(0, { immediate: true }); else window.scrollTo(0, 0); }, [pathname]);
  // Warm every page bundle for this role in the background so navigation is instant.
  useEffect(() => {
    if (!user) return undefined;
    // Wait until the first page has rendered, then load the rest one by one when the browser is idle.
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
    let cancelled = false;
    const queue = [...(PREFETCH[user.role] || [])];
    const next = () => { if (cancelled || !queue.length) return; idle(() => queue.shift()().catch(() => {}).finally(next)); };
    const t = setTimeout(next, 4000);
    return () => { cancelled = true; clearTimeout(t); };
  }, [user]);
  return (
    <>
      <Toasts />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={user ? <Navigate to={homeFor(user)} replace /> : <Auth mode="login" />} />
        <Route path="/register" element={user ? <Navigate to={homeFor(user)} replace /> : <Auth mode="register" />} />
        <Route element={<Protected />}>
          <Route path="/home" element={<Role roles={['citizen']}><Home /></Role>} />
          <Route path="/scan" element={<Role roles={['citizen']}><Scan /></Role>} />
          <Route path="/recycle" element={<Role roles={['citizen']}><Recycle /></Role>} />
          <Route path="/requests" element={<Role roles={['citizen']}><Requests /></Role>} />
          <Route path="/requests/:id" element={<Role roles={['citizen']}><RequestDetail /></Role>} />
          <Route path="/marketplace" element={<Role roles={['citizen', 'admin']}><Marketplace /></Role>} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/impact" element={<Role roles={['citizen']}><Impact /></Role>} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/partner" element={<Role roles={['partner']}><Partner /></Role>} />
          <Route path="/admin" element={<Role roles={['admin']}><Admin /></Role>} />
          <Route path="/developers" element={<Developers />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
