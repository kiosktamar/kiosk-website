import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  'data-testid'?: string;
}

export function Card({ children, className, 'data-testid': testId, ...rest }: CardProps) {
  return (
    <div
      data-testid={testId}
      className={[styles.card, className].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}
