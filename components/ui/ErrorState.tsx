'use client';

import { Button } from './Button';
import styles from './ErrorState.module.css';

export interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  'data-testid'?: string;
}

export function ErrorState({
  message,
  onRetry,
  retryLabel = 'נסה שוב',
  'data-testid': testId,
}: ErrorStateProps) {
  return (
    <div role="alert" className={styles.errorBox} data-testid={testId}>
      <p className={styles.message}>{message}</p>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
