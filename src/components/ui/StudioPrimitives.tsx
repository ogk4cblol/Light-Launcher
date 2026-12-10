import React from 'react';
import { Search, X } from 'lucide-react';

/**
 * Original geometric vector emblem for Save Editor (charcoal + violet-purple layers).
 */
export const SaveEditorMark: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="seMarkBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1e1b2e" />
        <stop offset="100%" stopColor="#11131a" />
      </linearGradient>
      <linearGradient id="seMarkAccent" x1="12" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#a78bfa" />
        <stop offset="100%" stopColor="#7c3aed" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#seMarkBg)" stroke="rgba(167,139,250,0.42)" strokeWidth="2" />
    <path
      d="M18 22C18 19.8 19.8 18 22 18H40L46 24V42C46 44.2 44.2 46 42 46H22C19.8 46 18 44.2 18 42V22Z"
      stroke="url(#seMarkAccent)"
      strokeWidth="2.8"
      fill="rgba(139,92,246,0.12)"
    />
    <rect x="24" y="18" width="13" height="9" rx="2" fill="#a78bfa" fillOpacity="0.9" />
    <rect x="24" y="33" width="16" height="13" rx="2.5" fill="rgba(255,255,255,0.08)" stroke="rgba(167,139,250,0.5)" strokeWidth="1.6" />
    <circle cx="32" cy="39.5" r="2.2" fill="#c4b5fd" />
  </svg>
);

export const StudioCard: React.FC<{
  title?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}> = ({ title, subtitle, badge, actions, children, className = '', style }) => (
  <section className={`se-card ${className}`} style={style}>
    {(title || actions || badge) && (
      <header className="se-card-header">
        <div className="se-card-header-left">
          {title && <h3 className="se-card-title">{title}</h3>}
          {subtitle && <p className="se-card-subtitle">{subtitle}</p>}
        </div>
        <div className="se-card-header-right">
          {badge}
          {actions}
        </div>
      </header>
    )}
    <div className="se-card-body">{children}</div>
  </section>
);

export const MetricTile: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'purple' | 'green' | 'amber';
  icon?: React.ReactNode;
}> = ({ label, value, hint, tone = 'default', icon }) => (
  <div className={`se-metric se-metric-${tone}`}>
    <div className="se-metric-top">
      <span className="se-metric-label">{label}</span>
      {icon && <span className="se-metric-ico">{icon}</span>}
    </div>
    <div className="se-metric-value">{value}</div>
    {hint && <div className="se-metric-hint">{hint}</div>}
  </div>
);

export const SearchField: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  style?: React.CSSProperties;
}> = ({ value, onChange, placeholder = 'Search...', style }) => (
  <div className="se-search-wrap" style={style}>
    <Search size={15} className="se-search-ico" />
    <input
      type="text"
      className="se-search-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
    {value && (
      <button
        type="button"
        className="se-search-clear"
        onClick={() => onChange('')}
        aria-label="Clear search"
      >
        <X size={13} />
      </button>
    )}
  </div>
);

export const PillBadge: React.FC<{
  children: React.ReactNode;
  tone?: 'neutral' | 'purple' | 'green' | 'amber' | 'red' | 'success' | 'warning' | 'muted' | 'info' | 'accent';
}> = ({ children, tone = 'neutral' }) => {
  const mapped =
    tone === 'success'
      ? 'green'
      : tone === 'warning'
        ? 'amber'
        : tone === 'muted'
          ? 'neutral'
          : tone === 'info' || tone === 'accent'
            ? 'purple'
            : tone;
  return <span className={`se-pill se-pill-${mapped}`}>{children}</span>;
};
