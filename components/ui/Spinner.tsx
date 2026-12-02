import styles from './Spinner.module.css';

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
  'data-testid'?: string;
}

export function Spinner({
  size = 'md',
  label = 'טוען',
  className,
  'data-testid': testId,
}: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      data-testid={testId}
      className={[styles.spinner, styles[size], className].filter(Boolean).join(' ')}
    />
  );
}
