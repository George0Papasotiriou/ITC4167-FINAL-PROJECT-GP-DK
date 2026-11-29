import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { celebrate } from './fx.js';

const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading
  const [meta, setMeta] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [balance, setBalance] = useState(null);
  const [unread, setUnread] = useState(0);
  const [live, setLive] = useState(false);
  const listeners = useRef(new Set());

  const toast = useCallback((t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x.slice(-3), { id, kind: 'info', ...t }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.duration || 5000);
  }, []);
  const dismiss = useCallback((id) => setToasts((x) => x.filter((y) => y.id !== id)), []);

  const refreshUser = useCallback(async () => {
    const { user } = await api.get('/auth/me');
    setUser(user);
    return user;
  }, []);

  useEffect(() => {
    refreshUser().catch(() => setUser(null));
    api.get('/meta').then(setMeta).catch(() => {});
  }, [refreshUser]);

  // Balance + unread counter for citizens
  const refreshCounters = useCallback(async () => {
    if (!user) return;
    try {
      const n = await api.get('/notifications');
      setUnread(n.filter((x) => !x.read).length);
      if (user.role === 'citizen') {
        const imp = await api.get('/me/impact');
        setBalance(imp.points);
      }
    } catch { /* ignore */ }
  }, [user]);
  useEffect(() => { refreshCounters(); }, [refreshCounters]);

  // Real-time: Server-Sent Events
  useEffect(() => {
    if (!user) return undefined;
    const es = new EventSource('/api/events');
    es.addEventListener('hello', () => setLive(true));
    es.onerror = () => setLive(false);
    const fan = (type) => (e) => {
      let data = {};
      try { data = JSON.parse(e.data); } catch { /* noop */ }
      listeners.current.forEach((fn) => fn(type, data));
      if (type === 'notification') {
        setUnread((u) => u + 1);
        toast({ kind: data.kind, title: data.title, body: data.body, link: data.link });
      }
      if (type === 'points') {
        setBalance(data.balance);
        if (data.delta > 0) celebrate(data.levelUp ? 'big' : 'normal');
      }
    };
    ['notification', 'points', 'request', 'stats', 'listing', 'audit', 'item', 'partner'].forEach((t) => es.addEventListener(t, fan(t)));
    return () => { es.close(); setLive(false); };
  }, [user, toast]);

  const subscribe = useCallback((fn) => { listeners.current.add(fn); return () => listeners.current.delete(fn); }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setUser(null); setBalance(null); setUnread(0);
  }, []);

  const value = useMemo(() => ({ user, setUser, refreshUser, meta, toast, toasts, dismiss, balance, setBalance, unread, setUnread, refreshCounters, live, subscribe, logout }),
    [user, refreshUser, meta, toast, toasts, dismiss, balance, unread, refreshCounters, live, subscribe, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);

/** Re-run `fn` whenever any of the given live event types arrives. */
export function useLive(types, fn) {
  const { subscribe } = useApp();
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => subscribe((type, data) => { if (types.includes(type)) ref.current(type, data); }), [subscribe, types.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Tiny data-fetching hook with live refresh. */
export function useFetch(url, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (silent = false) => {
    if (!url) return;
    if (!silent) setLoading(true);
    try { setData(await api.get(url)); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
  }, [url, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { data, setData, error, loading, reload: load };
}
