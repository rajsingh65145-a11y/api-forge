import type { ReactNode } from 'react';
import type { HttpMethod } from '../../types/api';
import './Badge.css';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | HttpMethod;

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span className={`af-badge af-badge--${tone.toLowerCase()} ${className}`.trim()}>
      {children}
    </span>
  );
}
