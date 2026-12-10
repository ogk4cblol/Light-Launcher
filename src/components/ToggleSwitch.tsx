import React from 'react';
import { motion } from 'motion/react';
import { SPRING_SNAPPY } from '../lib/motion';

interface ToggleSwitchProps {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  disabled = false,
  onChange,
  ariaLabel
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`ll-switch ${checked ? 'on' : ''} ${disabled ? 'disabled' : ''}`}
      onClick={() => !disabled && onChange(!checked)}
    >
      <motion.span
        className="ll-switch-thumb"
        layout
        transition={SPRING_SNAPPY}
      />
    </button>
  );
};
