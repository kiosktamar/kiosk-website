'use client';

import { useId } from 'react';
import styles from './Switch.module.css';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  'data-testid'?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  'data-testid': testId,
}: SwitchProps) {
  const labelId = useId();

  return (
    <div className={[styles.wrapper, disabled ? styles.wrapperDisabled : ''].filter(Boolean).join(' ')}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        data-testid={testId}
        className={styles.track}
        onClick={() => onChange(!checked)}
      >
        <span className={[styles.pill, checked ? styles.pillChecked : ''].filter(Boolean).join(' ')}>
          <span className={styles.thumb} />
        </span>
      </button>
      <span id={labelId} className={styles.label} onClick={() => !disabled && onChange(!checked)}>
        {label}
      </span>
    </div>
  );
}
