import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  flipped: boolean;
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
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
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
        String(o.label ?? '').toLowerCase().includes(q) ||
        (o.description && String(o.description).toLowerCase().includes(q)) ||
        (o.badge && String(o.badge).toLowerCase().includes(q))
    );
  }, [options, query]);

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.max(rect.width, 160);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const spaceBelow = Math.max(0, vh - rect.bottom - gap - 12);
    const spaceAbove = Math.max(0, rect.top - gap - 12);
    const needed = Math.min(300, Math.max(44, filtered.length * 38 + (searchable ? 42 : 0) + 12));
    const flip = spaceBelow < needed && spaceAbove > spaceBelow;
    const available = flip ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(72, Math.min(300, available || 72));
    setCoords({
      top: flip ? rect.top - gap : rect.bottom + gap,
      left,
      width,
      maxHeight,
      flipped: flip
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    computeCoords();
  }, [open, computeCoords, filtered.length]);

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
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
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
    const onReposition = () => computeCoords();

    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, filtered, highlightIdx, onChange, computeCoords]);

  const popover = (
    <AnimatePresence>
      {open && coords && (
        <motion.div
          ref={popoverRef}
          className="se-select-popover se-select-portal"
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: coords.width,
            transform: coords.flipped ? 'translateY(-100%)' : undefined,
            zIndex: 9999
          }}
          initial={{ opacity: 0, y: coords.flipped ? 6 : -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: coords.flipped ? 4 : -4, scale: 0.98 }}
          transition={{ duration: 0.13, ease: [0.16, 1, 0.3, 1] }}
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
          <div className="se-select-list" style={{ maxHeight: coords.maxHeight }}>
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
                      {opt.description && <span className="se-select-item-desc">{opt.description}</span>}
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
  );

  return (
    <div ref={rootRef} className={`se-select-root ${className}`} style={style}>
      <button
        ref={triggerRef}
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

      {typeof document !== 'undefined' ? createPortal(popover, document.body) : popover}
    </div>
  );
}
