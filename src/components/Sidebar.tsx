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
import { SaveEditorMark } from './ui/StudioPrimitives';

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
      animate={{ width: collapsed ? 66 : 228 }}
      transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
    >
      <div className="sidebar-brand" title="Save Editor & Light Launcher">
        <SaveEditorMark size={32} />
        {!collapsed && (
          <div className="brand-meta">
            <span className="brand-title">Save Editor</span>
            <span className="brand-sub">Light Launcher</span>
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
