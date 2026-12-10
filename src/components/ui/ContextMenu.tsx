import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ menu, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onClose, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [menu, onClose]);

  const clampedX = menu ? Math.min(menu.x, window.innerWidth - 230) : 0;
  const clampedY = menu ? Math.min(menu.y, window.innerHeight - Math.max(180, menu.items.length * 38)) : 0;

  return (
    <AnimatePresence>
      {menu && (
        <motion.div
          ref={ref}
          className="se-ctx-menu"
          style={{ left: Math.max(8, clampedX), top: Math.max(8, clampedY) }}
          initial={{ opacity: 0, scale: 0.95, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -2 }}
          transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
        >
          {menu.items.map((item) => (
            <React.Fragment key={item.id}>
              {item.dividerBefore && <div className="se-ctx-divider" />}
              <button
                type="button"
                disabled={item.disabled}
                className={`se-ctx-item ${item.danger ? 'danger' : ''}`}
                onClick={() => {
                  onClose();
                  item.onSelect();
                }}
              >
                {item.icon && <span className="se-ctx-ico">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            </React.Fragment>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
