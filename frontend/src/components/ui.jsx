import { cloneElement, useEffect, useId, useRef, useState } from 'react';
import { assetUrl } from '../lib/api';
import { PAYMENT_LABELS, STATUS_LABELS, money } from '../lib/format';
import { useLockBodyScroll } from '../lib/hooks';
import { Icon, categoryIcon } from './Icons';

export const Spinner = ({ size = 20 }) => <span className="spinner" style={{ width: size, height: size }} role="status" aria-label="Loading" />;

export const PageLoader = ({ label = 'Loading…' }) => (
    <div className="page-loader" role="status" aria-live="polite" aria-label={label}>
    <Spinner size={32} />
    <p>{label}</p>
  </div>
);

export const Skeleton = ({ height = 16, width = '100%', radius = 8, style }) => (
  <span className="skeleton" style={{ height, width, borderRadius: radius, ...style }} />
);

export function Button({ variant = 'primary', size, block, loading, icon, children, className = '', ...rest }) {
  const classes = ['btn', `btn-${variant}`, size && `btn-${size}`, block && 'btn-block', className].filter(Boolean).join(' ');
  return (
    <button className={classes} aria-busy={loading || undefined} disabled={loading || rest.disabled} {...rest}>
      {loading ? <Spinner size={16} /> : icon ? <Icon name={icon} size={size === 'sm' ? 15 : 18} /> : null}
      {children}
    </button>
  );
}

export function EmptyState({ icon = 'package', title, text, action }) {
  return (
    <div className="empty-state" role="alert" aria-live="assertive">
      <span className="empty-icon"><Icon name={icon} size={30} /></span>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="empty-state">
      <span className="empty-icon danger"><Icon name="alert" size={30} /></span>
      <h3>Something went wrong</h3>
      <p>{error?.message || 'We could not load this content.'}</p>
      {onRetry && <Button variant="secondary" onClick={onRetry} icon="refresh">Try again</Button>}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, size = 'md', labelledBy }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();
  useLockBodyScroll(true);

  useEffect(() => {
    const previous = document.activeElement;
    const onKey = (event) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key === 'Tab' && ref.current) {
        const focusable = ref.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const firstField = ref.current?.querySelector('input:not([type=hidden]), select, textarea');
    (firstField || ref.current)?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy || titleId} ref={ref} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog"><Icon name="close" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', danger, onConfirm, onCancel, children }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); }
  };
  return (
    <Modal
      title={title}
      size="sm"
      onClose={onCancel}
      footer={(
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={run} loading={busy}>{confirmLabel}</Button>
        </>
      )}
    >
      <p>{message}</p>
      {children}
    </Modal>
  );
}

export function Pagination({ page, pages, onChange }) {
  if (!pages || pages <= 1) return null;
  const numbers = [];
  for (let n = 1; n <= pages; n += 1) {
    if (n === 1 || n === pages || Math.abs(n - page) <= 1) numbers.push(n);
    else if (numbers[numbers.length - 1] !== '…') numbers.push('…');
  }
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><Icon name="left" size={16} /></button>
      {numbers.map((n, i) => (n === '…'
        ? <span key={`gap${i}`} className="gap">…</span>
        : <button key={n} type="button" className={n === page ? 'active' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => onChange(n)}>{n}</button>))}
      <button type="button" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page"><Icon name="right" size={16} /></button>
    </nav>
  );
}

export function Stars({ value = 0, count, size = 16, showCount = true }) {
  return (
    <span className="stars" title={`${value.toFixed(1)} out of 5`}>
      <span className="stars-row" role="img" aria-label={`Rated ${value.toFixed(1)} out of 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className="star-wrap" style={{ width: size, height: size }}>
            <Icon name="star" size={size} className="star-empty" />
            <span className="star-fill" style={{ width: `${Math.max(0, Math.min(1, value - (n - 1))) * 100}%` }}>
              <Icon name="star" size={size} fill className="star-full" />
            </span>
          </span>
        ))}
      </span>
      {showCount && count !== undefined && <span className="stars-count">({count})</span>}
    </span>
  );
}

export function StarInput({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const handleKeyDown = (event, current) => {
    if (!['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 1 : event.key === 'End' ? 5 : Math.max(1, Math.min(5, current + (['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : -1)));
    onChange(next);
    event.currentTarget.parentElement.querySelector(`[data-rating="${next}"]`)?.focus();
  };
  return (
    <div className="star-input" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n} type="button" role="radio" data-rating={n} tabIndex={value === n || (!value && n === 1) ? 0 : -1} aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onKeyDown={(event) => handleKeyDown(event, n)}
          className={n <= (hover || value) ? 'on' : ''} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)}
        >
          <Icon name="star" size={26} fill={n <= (hover || value)} />
        </button>
      ))}
    </div>
  );
}

export const Badge = ({ tone = 'neutral', children }) => <span className={`badge badge-${tone}`}>{children}</span>;

const STATUS_TONES = { pending: 'warn', approved: 'info', processing: 'info', shipped: 'brand', delivered: 'success', cancelled: 'danger' };
const PAYMENT_TONES = { unpaid: 'warn', paid: 'success', refunded: 'neutral' };
export const StatusBadge = ({ status }) => <Badge tone={STATUS_TONES[status] || 'neutral'}>{STATUS_LABELS[status] || status}</Badge>;
export const PaymentBadge = ({ status }) => <Badge tone={PAYMENT_TONES[status] || 'neutral'}>{PAYMENT_LABELS[status] || status}</Badge>;

export function Field({ label, error, hint, children, required }) {
  const id = useId();
  const control = cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-err` : hint ? `${id}-hint` : undefined });
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      {label && <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true"> *</span>}</label>}
      {control}
      {hint && !error && <small id={`${id}-hint`} className="hint">{hint}</small>}
      {error && <small id={`${id}-err`} className="error-text" role="alert">{error}</small>}
    </div>
  );
}

export function PasswordInput({ value, onChange, autoComplete = 'current-password', ...rest }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-input">
      <input type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} {...rest} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </div>
  );
}

export function QtyStepper({ value, min = 1, max = 99, onChange, label = 'Quantity' }) {
  return (
    <div className="qty" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Decrease quantity"><Icon name="minus" size={14} /></button>
      <span aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Increase quantity"><Icon name="plus" size={14} /></button>
    </div>
  );
}

export function Price({ price, compare, size = '' }) {
  return (
    <span className={`price ${size}`}>
      <strong>{money(price)}</strong>
      {compare ? <del>{money(compare)}</del> : null}
    </span>
  );
}

const TONES = 6;
export function ProductImage({ product, eager = false, className = '' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [product.image]);
  if (!product.image || failed) {
    const tone = (product.category_id || 0) % TONES;
    return (
      <div className={`img-fallback tone-${tone} ${className}`} role="img" aria-label={product.name || product.product_name}>
        <Icon name={categoryIcon(product.category)} size={44} strokeWidth={1.3} />
      </div>
    );
  }
  return <img className={className} src={assetUrl(product.image)} alt={product.name || product.product_name || ''} loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={eager ? 'high' : 'auto'} width="640" height="480" onError={() => setFailed(true)} />;
}

export function Avatar({ user, size }) {
  const cls = size ? `avatar${size === 'xl' ? ' xl' : ''}` : 'avatar';
  if (user?.avatar_url) {
    return <img className={`${cls} avatar-photo`} src={assetUrl(user.avatar_url)} alt={user.name} />;
  }
  return <span className={cls}>{(user?.name || '?').charAt(0).toUpperCase()}</span>;
}
