'use client';

import { Minus, Plus } from 'lucide-react';
import styles from './QuantityStepper.module.css';

export interface QuantityStepperProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (nextValue: number) => void;
  formatValue?: (value: number) => string;
  disabled?: boolean;
  'data-testid'?: string;
}

export function QuantityStepper({
  value,
  min = 0,
  max = Infinity,
  step = 1,
  onChange,
  formatValue,
  disabled = false,
  'data-testid': testId,
}: QuantityStepperProps) {
  const canDecrement = !disabled && value - step >= min;
  const canIncrement = !disabled && value + step <= max;

  return (
    <div className={styles.stepper} data-testid={testId}>
      <button
        type="button"
        className={styles.btn}
        aria-label="הפחת"
        disabled={!canDecrement}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        <Minus size={18} aria-hidden="true" />
      </button>
      <span className={styles.value} aria-live="polite">
        {formatValue ? formatValue(value) : value}
      </span>
      <button
        type="button"
        className={styles.btn}
        aria-label="הוסף"
        disabled={!canIncrement}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
