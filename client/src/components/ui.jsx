import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useInView } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ArrowRight, Check as CheckIcon, LoaderCircle, X } from 'lucide-react';
import QRCode from 'qrcode';
import { photoFor, photoSrcSet, photoUrl } from '../../../shared/photos.js';
import { CONDITION_CHECK, conditionFromCheck } from '../../../shared/condition.js';
import { STATUS } from '../lib/util.js';
import { useApp } from '../lib/store.jsx';

/* ---------- motion presets ---------- */
export const ease = [0.22, 1, 0.36, 1];
export const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } } };
export const rise = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: { duration: 0.75, ease } } };

export function Page({ children }) {
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
      {children}
    </motion.div>
  );
}

export function Stagger({ children, className = '', ...rest }) {
  return <motion.div className={className} variants={stagger} initial="hidden" animate="show" {...rest}>{children}</motion.div>;
}

export function Reveal({ children, delay = 0, y = 26, className = '', as = 'div', once = true }) {
  const M = motion[as];
  return (
    <M className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once, margin: '-8% 0px' }} transition={{ duration: 0.9, ease, delay }}>
      {children}
    </M>
  );
}

/** Headline that rises line by line from behind a mask. Pass lines as an array. */
export function Lines({ lines, className = '', delay = 0, as = 'h1', inView = false }) {
  const Tag = as;
  return (
    <Tag className={className}>
      {lines.map((l, i) => (
        <span key={i} className="mask">
          <motion.span initial={{ y: '105%' }} {...(inView ? { whileInView: { y: '0%' }, viewport: { once: true } } : { animate: { y: '0%' } })} transition={{ duration: 1.05, ease, delay: delay + i * 0.09 }}>{l}</motion.span>
        </span>
      ))}
    </Tag>
  );
}

export function Card({ children, className = '', variants = rise, ...rest }) {
  return <motion.div variants={variants} className={`card ${className}`} {...rest}>{children}</motion.div>;
}

export function PageHead({ label, title, lead, children }) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        {label && <motion.div className="label" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }}><span className="dot-live" style={{ animation: 'none', background: 'var(--signal)' }} /> {label}</motion.div>}
        <Lines lines={Array.isArray(title) ? title : [title]} className="h1" />
        {lead && <motion.p className="lead" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.7, ease }}>{lead}</motion.p>}
      </div>
      {children && <motion.div className="row wr" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>{children}</motion.div>}
    </div>
  );
}

/* ---------- photos ---------- */
/**
 * Real photo with fixed ratio (no layout shift), responsive srcset, lazy loading
 * and a fade-in once decoded. `src` may be an Unsplash id, a data URL or a URL.
 */
export function Photo({ src, ratio, alt = '', className = '', style, sizes = '(max-width: 760px) 100vw, 40vw', eager = false, w = 900, layoutId, children }) {
  const [ready, setReady] = useState(false);
  const ref = useRef(null);
  useEffect(() => { setReady(false); }, [src]);
  useEffect(() => { if (ref.current?.complete && ref.current.naturalWidth) setReady(true); }, [src]);
  const M = layoutId ? motion.div : 'div';
  return (
    <M layoutId={layoutId} className={`photo ${className}`} style={{ aspectRatio: ratio, ...style }}>
      {src && (
        <img ref={ref} src={photoUrl(src, w)} srcSet={photoSrcSet(src)} sizes={sizes} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
          className={ready ? 'ready' : ''} onLoad={() => setReady(true)} onError={() => setReady(true)} />
      )}
      {children}
    </M>
  );
}

/** Resolve the best picture for an item-like record. */
export const itemSrc = (it) => it?.image || it?.photo || photoFor(it?.title || it?.item_title || '', it?.category, it?.id || 0);

/* ---------- numbers ---------- */
export function Count({ value = 0, decimals = 0, duration = 1.6, suffix = '', prefix = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const prev = useRef(0);
  useEffect(() => {
    if (!inView || !ref.current) return undefined;
    const from = prev.current;
    prev.current = value;
    const ctl = animate(from, value, { duration, ease, onUpdate: (v) => { if (ref.current) ref.current.textContent = prefix + Number(v).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix; } });
    return () => ctl.stop();
  }, [value, inView, decimals, duration, prefix, suffix]);
  return <span ref={ref}>{prefix}0{suffix}</span>;
}

export function Meter({ value, color, delay = 0 }) {
  return <div className="meter"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} transition={{ duration: 1.2, ease, delay }} style={color ? { background: color } : undefined} /></div>;
}

/* ---------- buttons ---------- */
export function Button({ children, variant = 'ink', size, block, loading, icon: I, arrow, className = '', ...rest }) {
  return (
    <motion.button whileTap={{ scale: 0.97 }} className={`btn ${variant} ${size || ''} ${block ? 'block' : ''} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <LoaderCircle size={17} className="spin" /> : I && <I size={17} />}
      {children}
      {arrow && !loading && <ArrowRight size={17} className="arrow" />}
    </motion.button>
  );
}
export function LinkButton({ to, children, variant = 'ink', size, icon: I, arrow, className = '' }) {
  return <Link to={to} className={`btn ${variant} ${size || ''} ${className}`}>{I && <I size={17} />}{children}{arrow && <ArrowRight size={17} className="arrow" />}</Link>;
}

/* ---------- verified hand-overs ---------- */
/** The citizen's single-use pass: a QR the partner scans, with the same 6-character code to type if scanning fails. */
export function PassQR({ code, size = 200, caption }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { if (code) QRCode.toDataURL(`RH:${code}`, { margin: 1, width: size * 2, color: { dark: '#15140F', light: '#FFFFFF' } }).then(setSrc).catch(() => setSrc(null)); }, [code, size]);
  if (!code) return null;
  return (
    <div className="stack" style={{ alignItems: 'center', gap: 10 }}>
      <div style={{ width: size, height: size, borderRadius: 14, background: '#fff', boxShadow: '0 0 0 1px var(--line)', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
        {src ? <img src={src} alt={`QR pass ${code}`} style={{ width: size - 12, height: size - 12 }} /> : <div className="skel" style={{ width: size - 24, height: size - 24 }} />}
      </div>
      <div className="mono-n" style={{ fontSize: 26, letterSpacing: '0.28em', fontWeight: 600 }} aria-label="Hand-over code">{code}</div>
      {caption && <p className="tiny faint" style={{ textAlign: 'center', maxWidth: 260 }}>{caption}</p>}
    </div>
  );
}

/** Three quick questions; the answers, not the AI, set the item's condition. */
export function ConditionCheck({ value = {}, onChange, hint, conditions }) {
  const derived = conditionFromCheck(value);
  return (
    <div className="stack" style={{ gap: 12 }}>
      {Object.entries(CONDITION_CHECK).map(([k, q]) => (
        <div key={k} className="field">
          <label>{q.label}</label>
          <Pills id={`cc-${k}`} value={value[k]} onChange={(v) => onChange({ ...value, [k]: v })} options={Object.entries(q.options).map(([o, label]) => ({ value: o, label }))} />
        </div>
      ))}
      <div className="row wr" style={{ gap: 8 }}>
        <span className={`tag ${derived ? 'leaf' : ''}`}>{derived ? `Condition: ${conditions?.[derived]?.label || derived}` : 'Answer all three to set the condition'}</span>
        {hint && <span className="tag">AI guess: {conditions?.[hint]?.label || hint}</span>}
      </div>
    </div>
  );
}
export { conditionFromCheck };

/* ---------- small things ---------- */
const TONE = { amber: 'sun', blue: 'sky', violet: 'plum', cyan: 'sky', green: 'leaf', red: 'red', '': '' };
export function Status({ status }) {
  const s = STATUS[status] || { label: status, tone: '' };
  return <span className={`tag ${TONE[s.tone] ?? ''}`}>{['requested', 'accepted', 'scheduled', 'in_transit'].includes(status) && <span className="dot-live" />}{s.label}</span>;
}

export function Skeleton({ h = 18, w = '100%', r = 12, style }) {
  return <div className="skel" style={{ height: h, width: w, borderRadius: r, ...style }} />;
}
export function SkeletonPage() {
  return (
    <div className="stack s3" style={{ paddingTop: 20 }}>
      <Skeleton h={18} w={160} /><Skeleton h={64} w="55%" />
      <div className="grid g4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={120} r={18} />)}</div>
      <div className="grid g2"><Skeleton h={320} r={18} /><Skeleton h={320} r={18} /></div>
    </div>
  );
}

export function Empty({ title, body, action }) {
  return (
    <div className="empty">
      <div className="serif" style={{ fontSize: 56, lineHeight: 0.8, color: 'var(--ink-3)' }}>∅</div>
      <div className="h3">{title}</div>
      {body && <p className="small" style={{ maxWidth: 340 }}>{body}</p>}
      {action}
    </div>
  );
}

export function Avatar({ name = '?', size = 38, hue = 20 }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return <div style={{ width: size, height: size, flex: `0 0 ${size}px`, borderRadius: '50%', display: 'grid', placeItems: 'center', fontFamily: 'var(--serif)', fontSize: size * 0.46, color: 'var(--paper-hi)', background: `hsl(${hue} 22% 22%)` }}>{initials}</div>;
}

export function Tabs({ options, value, onChange, id }) {
  return (
    <div className="tabs" role="tablist">
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        return (
          <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
            {typeof o === 'string' ? o : o.label}
            {value === v && <motion.span layoutId={`tab-${id}`} className="bar" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
          </button>
        );
      })}
    </div>
  );
}

export function Pills({ options, value, onChange, id }) {
  return (
    <div className="pills" role="tablist">
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        return (
          <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
            {value === v && <motion.span layoutId={`pill-${id}`} className="pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            {typeof o === 'string' ? o : o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <motion.span className="knob" animate={{ left: on ? 21 : 3 }} transition={{ type: 'spring', stiffness: 600, damping: 34 }} />
    </button>
  );
}

export function Check({ checked, onChange, children }) {
  return (
    <label className="check">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="box"><CheckIcon size={13} strokeWidth={3} /></span>
      <span>{children}</span>
    </label>
  );
}

export function Modal({ open, onClose, children, wide }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    window.__lenis?.stop();
    return () => { window.removeEventListener('keydown', onKey); window.__lenis?.start(); };
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" data-lenis-prevent initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div role="dialog" aria-modal="true" className={`modal ${wide ? 'wide' : ''}`} initial={{ opacity: 0, y: 40, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.98 }} transition={{ duration: 0.55, ease }}>
            {onClose && <button className="icon-btn close" onClick={onClose} aria-label="Close"><X size={18} /></button>}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Six-box one-time-code input with paste and auto-advance. */
export function OtpInput({ value, onChange, onComplete, autoFocus = true, disabled }) {
  const refs = useRef([]);
  const digits = (value || '').padEnd(6, ' ').slice(0, 6).split('');
  const set = (i, d) => {
    const next = digits.slice();
    next[i] = d;
    const v = next.join('').replace(/\s+$/, '');
    onChange(v.replace(/ /g, ''));
    if (d && i < 5) refs.current[i + 1]?.focus();
    const clean = next.join('').replace(/\s/g, '');
    if (clean.length === 6) onComplete?.(clean);
  };
  useEffect(() => { if (autoFocus) refs.current[0]?.focus(); }, [autoFocus]);
  return (
    <div className="otp" onPaste={(e) => {
      const t = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
      if (t) { e.preventDefault(); onChange(t); if (t.length === 6) onComplete?.(t); refs.current[Math.min(5, t.length)]?.focus(); }
    }}>
      {digits.map((d, i) => (
        <span key={i} style={{ display: 'contents' }}>
          {i === 3 && <span className="gap" />}
          <input ref={(el) => (refs.current[i] = el)} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={1} aria-label={`Digit ${i + 1}`} disabled={disabled}
            value={d.trim()} onChange={(e) => set(i, e.target.value.replace(/\D/g, '').slice(-1))}
            onKeyDown={(e) => { if (e.key === 'Backspace' && !d.trim() && i > 0) refs.current[i - 1]?.focus(); }} />
        </span>
      ))}
    </div>
  );
}

/* ---------- toasts ---------- */
export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div key={t.id} layout className="toast" initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: 0.97, transition: { duration: 0.25 } }} transition={{ duration: 0.55, ease }} onClick={() => dismiss(t.id)}>
            <span className={`ti ${t.kind}`} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{t.title}</div>
              {t.body && <div className="tb">{t.body}</div>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ---------- brand mark ---------- */
export function Mark({ size = 34, color = 'var(--ink)', accent = 'var(--signal)', spin }) {
  return (
    <motion.svg viewBox="0 0 64 64" width={size} height={size} className="mark" animate={spin ? { rotate: 360 } : undefined} transition={spin ? { duration: 12, repeat: Infinity, ease: 'linear' } : undefined}>
      <circle cx="32" cy="32" r="32" fill={color} />
      <path d="M20 38a13 13 0 1 1 9 6" fill="none" stroke="var(--paper-hi)" strokeWidth="4" strokeLinecap="round" />
      <path d="M24 46l5-2-2-5" fill="none" stroke="var(--paper-hi)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="44" cy="22" r="5" fill={accent} />
    </motion.svg>
  );
}
export function Wordmark({ size }) {
  return <span className="wordmark" style={size ? { fontSize: size } : undefined}><Mark size={size ? size * 1.3 : 34} /><span>Recycling<i>Hub</i></span></span>;
}
