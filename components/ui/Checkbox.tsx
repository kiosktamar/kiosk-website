'use client';

import { useId } from 'react';
import styles from './Checkbox.module.css';

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  'data-testid'?: string;
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled = false,
  'data-testid': testId,
}: CheckboxProps) {
  const id = useId();

  return (
    <label
      htmlFor={id}
      className={[styles.label, disabled ? styles.disabled : ''].filter(Boolean).join(' ')}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        className={styles.input}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}
