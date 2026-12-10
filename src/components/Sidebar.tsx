import React from 'react';
import { motion } from 'motion/react';
import {
  Save,
  FileText,
  Gamepad2,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { LauncherStateSnapshot } from '../../electron/services/types';
import { EASE_OUT_EXPO } from '../lib/motion';

interface SidebarProps {
  state: LauncherStateSnapshot;
  iconDataUrl: string | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectLibrary: () => void;
  onShortcut: (kind: 'saves' | 'log' | 'game' | 'package') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  state,
  iconDataUrl,
  collapsed,
  onToggleCollapse,
  onSelectLibrary,
  onShortcut
}) => {
  return (
    <motion.aside
      className={`sidebar ${collapsed ? 'collapsed' : ''}`}
      initial={false}
      animate={{ width: collapsed ? 64 : 212 }}
      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
    >
      <div className="sidebar-brand" title="Light Launcher">
        <svg className="brand-icon" viewBox="0 0 256 256" aria-hidden="true">
          <defs>
            <linearGradient id="llGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="256" height="256" rx="56" fill="url(#llGrad)" />
          <path d="M84 62 H118 L104 158 H164 L158 190 H66 Z" fill="#ffffff" />
          <path
            d="M176 132 L184 150 L203 152 L188 165 L192 184 L176 174 L160 184 L164 165 L149 152 L168 150 Z"
            fill="#fef08a"
          />
        </svg>
        {!collapsed && (
          <div className="brand-meta">
            <span className="brand-title">Light Launcher</span>
            <span className="brand-sub">GTA VI Suite</span>
          </div>
        )}
      </div>

      {!collapsed && <div className="sidebar-section-label">My library</div>}
      <motion.button
        className="library-item"
        whileHover={{ x: collapsed ? 0 : 2 }}
        whileTap={{ scale: 0.985 }}
        onClick={onSelectLibrary}
        title="Grand Theft Auto VI"
      >
        <motion.span className="library-indicator" layoutId="library-indicator" />
        <span className="vi-badge">
          {iconDataUrl ? <img src={iconDataUrl} alt="VI" /> : 'VI'}
        </span>
        {!collapsed && <span>Grand Theft Auto VI</span>}
      </motion.button>

      <div className="shortcuts-group">
        {!collapsed && <div className="sidebar-section-label">Shortcuts</div>}
        {[
          { id: 'saves' as const, label: 'Saves folder', Icon: Save },
          { id: 'log' as const, label: 'Open log', Icon: FileText },
          { id: 'game' as const, label: 'Game folder', Icon: Gamepad2 },
          { id: 'package' as const, label: 'Package folder', Icon: FolderOpen }
        ].map(({ id, label, Icon }) => (
          <motion.button
            key={id}
            className="shortcut-btn"
            whileHover={{ x: collapsed ? 0 : 2 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onShortcut(id)}
            title={label}
          >
            <Icon size={15} />
            {!collapsed && <span>{label}</span>}
          </motion.button>
        ))}
      </div>

      <div className="sidebar-divider" />

      <div className="sidebar-footer">
        <motion.button
          className="collapse-btn"
          whileTap={{ scale: 0.92 }}
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </motion.button>
        {!collapsed && <span className="version-pill">v{state.appVersion}</span>}
      </div>
    </motion.aside>
  );
};
