import React from 'react';
import { motion } from 'motion/react';
import { Minus, Square, Copy, X } from 'lucide-react';
import { NavTab } from '../../electron/services/types';
import { SPRING_SNAPPY } from '../lib/motion';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  hasUpdate: boolean;
  hasLauncherUpdate?: boolean;
  hasCrashes: boolean;
  isMaximized: boolean;
}

const TABS: { id: NavTab; label: string }[] = [
  { id: 'play', label: 'PLAY' },
  { id: 'servers', label: 'SERVERS' },
  { id: 'mods', label: 'MODS' },
  { id: 'saves', label: 'SAVES' },
  { id: 'save-garage', label: 'SAVE EDITOR' },
  { id: 'settings', label: 'SETTINGS' },
  { id: 'log', label: 'LOG' },
  { id: 'crash', label: 'CRASH' }
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  hasUpdate,
  hasLauncherUpdate,
  hasCrashes,
  isMaximized
}) => {
  return (
    <header className="topbar">
      <div style={{ width: 108 }} />
      <nav className="top-nav" aria-label="Main navigation">
        {TABS.map((t) => {
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              className={`nav-tab ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTab(t.id)}
            >
              {t.label}
              {t.id === 'play' && hasUpdate && <span className="nav-badge" title="Runtime update available" />}
              {t.id === 'settings' && hasLauncherUpdate && (
                <span className="nav-badge" title="Light Launcher update available" />
              )}
              {t.id === 'crash' && hasCrashes && <span className="nav-badge" title="Crash reports" />}
              {isActive && (
                <motion.span
                  className="nav-underline"
                  layoutId="top-nav-underline"
                  transition={SPRING_SNAPPY}
                />
              )}
            </button>
          );
        })}
      </nav>
      <div className="window-controls">
        <button className="win-btn" onClick={() => window.lightLauncher.windowMinimize()} title="Minimize">
          <Minus size={14} />
        </button>
        <button
          className="win-btn"
          onClick={() => window.lightLauncher.windowMaximize()}
          title={isMaximized ? 'Restore' : 'Maximize'}
        >
          {isMaximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button className="win-btn close" onClick={() => window.lightLauncher.windowClose()} title="Close">
          <X size={15} />
        </button>
      </div>
    </header>
  );
};
