import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  'data-testid'?: string;
}

export function EmptyState({
  title,
  description,
  action,
  'data-testid': testId,
}: EmptyStateProps) {
  return (
    <div className={styles.empty} data-testid={testId}>
      <p className={styles.title}>{title}</p>
      {description ? <p className={styles.description}>{description}</p> : null}
      {action ? <div>{action}</div> : null}
    </div>
  );
}
