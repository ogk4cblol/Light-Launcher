import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastNotice {
  id: string;
  message: string;
  tone: ToastTone;
  title?: string;
  durationMs?: number;
}

export type ToastItem = ToastNotice;

interface ToastCardProps {
  toast: ToastNotice;
  onDismiss: (id: string) => void;
}

const DEFAULT_TITLES: Record<ToastTone, string> = {
  success: 'Success',
  error: 'Error',
  warning: 'Warning',
  info: 'Notice'
};

/**
 * Sanitizes any user-facing notification text so undefined, null, NaN, or raw JS objects never leak.
 */
export function sanitizeNotificationText(input: unknown, fallback = ''): string {
  if (input === null || input === undefined) return fallback;
  let str = typeof input === 'string' ? input : input instanceof Error ? input.message : String(input);
  str = str
    .replace(/https?:\/\/[a-z0-9.-]*hstgr\.cloud(?::\d+)?[^\s)"']*/gi, 'Official Update Service')
    .replace(/\bundefined\b/gi, '')
    .replace(/\bNaN\b/g, '')
    .replace(/\[object Object\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .trim();
  return str || fallback;
}

const ToastCard: React.FC<ToastCardProps> = ({ toast, onDismiss }) => {
  const totalMs = toast.durationMs ?? (toast.tone === 'error' ? 6000 : 4600);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(100);
  const remainingRef = useRef(totalMs);
  const lastTickRef = useRef<number>(performance.now());

  useEffect(() => {
    if (paused) return;
    lastTickRef.current = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = now - lastTickRef.current;
      lastTickRef.current = now;
      remainingRef.current = Math.max(0, remainingRef.current - dt);
      const pct = (remainingRef.current / totalMs) * 100;
      setProgress(pct);
      if (remainingRef.current <= 0) {
        onDismiss(toast.id);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [paused, totalMs, toast.id, onDismiss]);

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'warning'
        ? AlertTriangle
        : toast.tone === 'error'
          ? XCircle
          : Info;

  const safeTitle = sanitizeNotificationText(toast.title, DEFAULT_TITLES[toast.tone]);
  const safeMsg = sanitizeNotificationText(toast.message, 'Operation completed.');

  return (
    <motion.div
      layout
      role={toast.tone === 'error' ? 'alert' : 'status'}
      className={`se-toast se-toast-${toast.tone} ${paused ? 'is-paused' : ''}`}
      initial={{ opacity: 0, y: 18, x: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 32, scale: 0.94 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="se-toast-inner">
        <span className="se-toast-ico" aria-hidden="true">
          <Icon size={17} />
        </span>
        <div className="se-toast-body">
          <div className="se-toast-title">{safeTitle}</div>
          <div className="se-toast-msg">{safeMsg}</div>
        </div>
        <button
          type="button"
          className="se-toast-close"
          onClick={() => onDismiss(toast.id)}
          aria-label="Dismiss notification"
          title="Dismiss"
        >
          <X size={14} />
        </button>
      </div>
      <div className="se-toast-progress-track" aria-hidden="true">
        <div
          className="se-toast-progress-bar"
          style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress / 100))})` }}
        />
      </div>
    </motion.div>
  );
};

interface ToastCenterProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
  elevated?: boolean;
}

export const ToastCenter: React.FC<ToastCenterProps> = ({ toasts, onDismiss, elevated }) => {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className={`se-toast-stack ${elevated ? 'is-elevated' : ''}`}
      style={{ zIndex: 9950 }}
      role="region"
      aria-label="Notifications"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>,
    document.body
  );
};
