import styles from './Skeleton.module.css';

export interface SkeletonProps {
  variant?: 'line' | 'card';
  count?: number;
  'data-testid'?: string;
}

export function Skeleton({ variant = 'line', count = 1, 'data-testid': testId }: SkeletonProps) {
  return (
    <div className={styles.list} aria-busy="true" aria-label="טוען" data-testid={testId}>
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className={[styles.item, variant === 'card' ? styles.card : styles.line].join(' ')}
        />
      ))}
    </div>
  );
}
