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
    const margin = 10;
    const viewport = window.visualViewport;
    const vw = viewport?.width ?? window.innerWidth;
    const vh = viewport?.height ?? window.innerHeight;
    const viewLeft = viewport?.offsetLeft ?? 0;
    const viewTop = viewport?.offsetTop ?? 0;
    const width = Math.min(Math.max(rect.width, 160), Math.max(160, vw - margin * 2));
    const left = Math.max(viewLeft + margin, Math.min(rect.left, viewLeft + vw - width - margin));
    const spaceBelow = Math.max(0, viewTop + vh - rect.bottom - gap - margin);
    const spaceAbove = Math.max(0, rect.top - gap - margin - viewTop);
    const searchH = searchable ? 44 : 0;
    const needed = Math.min(280, Math.max(48, filtered.length * 42 + searchH + 12));
    const flip = spaceBelow < needed && spaceAbove > spaceBelow;
    const available = Math.max(48, flip ? spaceAbove : spaceBelow);
    const maxHeight = Math.min(280, available);
    const top = flip
      ? Math.max(viewTop + margin + Math.min(maxHeight, spaceAbove), rect.top - gap)
      : Math.min(rect.bottom + gap, viewTop + vh - margin - 48);
    setCoords({
      top,
      left,
      width,
      maxHeight,
      flipped: flip
    });
  }, [filtered.length, searchable]);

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
    const item = popoverRef.current?.querySelectorAll('.se-select-item')[highlightIdx] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [highlightIdx, open, coords?.maxHeight]);

  useLayoutEffect(() => {
    if (!open || !coords || !popoverRef.current) return;
    const box = popoverRef.current.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewTop = viewport?.offsetTop ?? 0;
    const viewBottom = viewTop + (viewport?.height ?? window.innerHeight);
    const overflowBottom = box.bottom - (viewBottom - 8);
    const overflowTop = viewTop + 8 - box.top;
    const overflow = Math.max(overflowBottom, overflowTop, 0);
    if (overflow > 1 && coords.maxHeight - overflow >= 48) {
      setCoords((current) => (current ? { ...current, maxHeight: Math.max(48, current.maxHeight - overflow - 2) } : current));
    }
  }, [open, coords, filtered.length]);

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
    const onReposition = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && popoverRef.current?.contains(target)) return;
      computeCoords();
    };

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
            zIndex: 9999,
            maxHeight: coords.maxHeight,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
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
          <div
            className="se-select-list"
            style={{
              maxHeight: Math.max(36, coords.maxHeight - (searchable ? 44 : 0)),
              overflowY: 'auto',
              overflowX: 'hidden'
            }}
            onWheel={(event) => event.stopPropagation()}
          >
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
