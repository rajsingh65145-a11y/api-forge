import type { ButtonHTMLAttributes, ReactNode } from 'react';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  leftIcon,
  rightIcon,
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`af-btn af-btn--${variant} af-btn--${size} ${className}`.trim()}
      {...props}
    >
      {leftIcon && <span className="af-btn__icon">{leftIcon}</span>}
      {children && <span>{children}</span>}
      {rightIcon && <span className="af-btn__icon">{rightIcon}</span>}
    </button>
  );
}
