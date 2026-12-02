'use client';

import styles from './ChipToggle.module.css';

export interface ChipToggleProps {
  selected: boolean;
  label: string;
  sublabel?: string;
  disabled?: boolean;
  onClick: () => void;
  'data-testid'?: string;
}

export function ChipToggle({
  selected,
  label,
  sublabel,
  disabled = false,
  onClick,
  'data-testid': testId,
}: ChipToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      data-testid={testId}
      className={[styles.chip, selected ? styles.chipSelected : ''].filter(Boolean).join(' ')}
      onClick={onClick}
    >
      <span>{label}</span>
      {sublabel ? <span className={styles.sublabel}>{sublabel}</span> : null}
    </button>
  );
}
