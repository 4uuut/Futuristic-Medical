import React, { useState } from 'react';
import { triggerHaptic } from '../utils/haptics';
import type { HapticPattern } from '../types/medical';

interface HapticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  haptic?: HapticPattern;
  children: React.ReactNode;
}

export const HapticButton: React.FC<HapticButtonProps> = ({
  haptic = 'tap',
  onClick,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}) => {
  const [rippleKey, setRippleKey] = useState(0);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    triggerHaptic(haptic);
    setRippleKey((prev) => prev + 1);
    onClick?.(e);
  };

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={handleClick}
      className={`relative overflow-hidden transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      {...rest}
    >
      {rippleKey > 0 && (
        <span
          key={rippleKey}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] border border-cyan-400/50 animate-haptic-ripple"
        />
      )}
      {children}
    </button>
  );
};
