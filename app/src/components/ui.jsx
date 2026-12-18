import { useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Search, AlertTriangle, AlertOctagon, CheckCircle2, MinusCircle, Inbox } from "lucide-react";
import { breakdown, fmtNum, levelLabel, STATUS } from "../lib/stock";

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = "", pad = true }) {
  return (
    <section className={`card ${pad ? "" : "card-flush"} ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          {title && (typeof title === "string" ? <h2 className="card-title">{title}</h2> : <div className="card-title">{title}</div>)}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

const TONE_ICON = { critical: AlertOctagon, warning: AlertTriangle, good: CheckCircle2, neutral: MinusCircle };
export function Badge({ tone = "neutral", children, icon = true }) {
  const Icon = TONE_ICON[tone];
  return (
    <span className={`badge badge-${tone}`}>
      {icon && Icon && <Icon size={13} aria-hidden="true" />}
      {children}
    </span>
  );
}
export function StatusBadge({ status, short }) {
  const s = STATUS[status];
  return <Badge tone={s.tone}>{short ? s.short || s.label : s.label}</Badge>;
}

export function StatTile({ label, value, hint, tone, icon: Icon, onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`stat-tile ${tone ? `stat-${tone}` : ""} ${onClick ? "is-clickable" : ""}`} onClick={onClick} type={onClick ? "button" : undefined}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && <span className="stat-icon"><Icon size={18} /></span>}
      </div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </Tag>
  );
}

/** Quantité principale + décomposition palette / fardeau / unité. */
export function Qty({ qty, product, strong }) {
  const b = breakdown(qty, product);
  return (
    <span className="qty">
      <span className={`qty-main ${strong ? "is-strong" : ""} ${qty < 0 ? "is-neg" : ""}`}>
        {fmtNum(qty)} <span className="qty-unit">{levelLabel(product, "unit", Math.abs(qty) > 1)}</span>
      </span>
      {b && <span className="qty-sub">{b}</span>}
    </span>
  );
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = "md" }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div
            className={`modal modal-${size}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, y: 24, transition: { duration: 0.18 } }}
          >
            <header className="modal-head">
              <div>
                <h2 className="modal-title">{title}</h2>
                {subtitle && <p className="modal-subtitle">{subtitle}</p>}
              </div>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
                <X size={20} />
              </button>
            </header>
            <div className="modal-body">{children}</div>
            {footer && <footer className="modal-foot">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export function FormField({ label, children, hint, error, className = "" }) {
  return (
    <label className={`ff ${error ? "ff-error" : ""} ${className}`}>
      <span className="ff-label">{label}</span>
      {children}
      {error ? <span className="ff-msg ff-msg-error">{error}</span> : hint ? <span className="ff-msg">{hint}</span> : null}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = "Rechercher…" }) {
  return (
    <div className="search">
      <Search size={16} aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Segmented({ value, onChange, options, size }) {
  return (
    <div className={`segmented ${size === "sm" ? "segmented-sm" : ""}`} role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={value === o.value ? "is-active" : ""} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count != null && <span className="seg-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title = "Aucune donnée", text, icon: Icon = Inbox, action }) {
  return (
    <div className="empty">
      <Icon size={28} aria-hidden="true" />
      <p className="empty-title">{title}</p>
      {text && <p className="empty-text">{text}</p>}
      {action}
    </div>
  );
}

export function Select({ value, onChange, children, ...rest }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {children}
    </select>
  );
}
