import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastNotice {
  id: string;
  message: string;
  tone: ToastTone;
  title?: string;
}

interface ToastCenterProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
}

export const ToastCenter: React.FC<ToastCenterProps> = ({ toasts, onDismiss }) => {
  return (
    <div className="se-toast-stack" role="region" aria-label="Notifications">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon =
            t.tone === 'success'
              ? CheckCircle2
              : t.tone === 'warning'
                ? AlertTriangle
                : t.tone === 'error'
                  ? XCircle
                  : Info;
          return (
            <motion.div
              key={t.id}
              layout
              className={`se-toast se-toast-${t.tone}`}
              initial={{ opacity: 0, x: 28, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.95 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="se-toast-ico">
                <Icon size={17} />
              </span>
              <div className="se-toast-body">
                {t.title && <div className="se-toast-title">{t.title}</div>}
                <div className="se-toast-msg">{t.message}</div>
              </div>
              <button
                type="button"
                className="se-toast-close"
                onClick={() => onDismiss(t.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
