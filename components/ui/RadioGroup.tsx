'use client';

import { useId } from 'react';
import styles from './RadioGroup.module.css';

export interface RadioOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface RadioGroupProps<T extends string> {
  name?: string;
  legend?: string;
  value: T;
  options: readonly RadioOption<T>[];
  onChange: (value: T) => void;
  'data-testid'?: string;
}

export function RadioGroup<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
  'data-testid': testId,
}: RadioGroupProps<T>) {
  const autoName = useId();
  const groupName = name ?? autoName;

  return (
    <fieldset className={styles.group} data-testid={testId}>
      {legend ? <legend className={styles.legend}>{legend}</legend> : null}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={[styles.option, selected ? styles.optionSelected : '']
              .filter(Boolean)
              .join(' ')}
          >
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={selected}
              disabled={option.disabled}
              className={styles.input}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
