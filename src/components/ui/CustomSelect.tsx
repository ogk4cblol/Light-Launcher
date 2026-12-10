import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
}

interface CustomSelectProps<T extends string = string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  ariaLabel?: string;
}

export function CustomSelect<T extends string = string>({
  value,
  options,
  onChange,
  placeholder = 'Select an option...',
  searchable = false,
  disabled = false,
  className = '',
  style,
  ariaLabel
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.description && o.description.toLowerCase().includes(q)) ||
        (o.badge && o.badge.toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const idx = filtered.findIndex((o) => o.value === value);
    setHighlightIdx(idx >= 0 ? idx : 0);
    if (searchable) {
      setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open, searchable, value, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[highlightIdx]) {
        e.preventDefault();
        onChange(filtered[highlightIdx].value);
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, filtered, highlightIdx, onChange]);

  return (
    <div ref={rootRef} className={`se-select-root ${className}`} style={style}>
      <button
        type="button"
        className={`se-select-trigger ${open ? 'open' : ''}`}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
      >
        <span className="se-select-value">
          {selected ? (
            <>
              <span className="se-select-value-label">{selected.label}</span>
              {selected.badge && <span className="se-select-inline-badge">{selected.badge}</span>}
            </>
          ) : (
            <span className="se-select-placeholder">{placeholder}</span>
          )}
        </span>
        <ChevronDown size={15} className={`se-select-chevron ${open ? 'rotated' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="se-select-popover"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          >
            {searchable && (
              <div className="se-select-search-wrap">
                <Search size={13} className="se-select-search-ico" />
                <input
                  ref={searchRef}
                  type="text"
                  className="se-select-search"
                  placeholder="Filter options..."
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHighlightIdx(0);
                  }}
                />
              </div>
            )}
            <div className="se-select-list">
              {filtered.length === 0 ? (
                <div className="se-select-empty">No matching options</div>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightIdx;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`se-select-item ${isSelected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''}`}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                    >
                      <div className="se-select-item-main">
                        <span className="se-select-item-label">{opt.label}</span>
                        {opt.description && (
                          <span className="se-select-item-desc">{opt.description}</span>
                        )}
                      </div>
                      <div className="se-select-item-right">
                        {opt.badge && <span className="se-select-item-badge">{opt.badge}</span>}
                        {isSelected && <Check size={14} className="se-select-check" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
