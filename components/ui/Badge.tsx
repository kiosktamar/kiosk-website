import type { ReactNode } from 'react';
import styles from './Badge.module.css';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary';

export interface BadgeProps {
  tone: BadgeTone;
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
}

export function Badge({ tone, children, className, 'data-testid': testId }: BadgeProps) {
  return (
    <span
      data-testid={testId}
      className={[styles.badge, styles[tone], className].filter(Boolean).join(' ')}
    >
      {children}
    </span>
  );
}
