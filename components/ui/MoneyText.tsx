import { Money } from '@/lib/domain/Money';
import styles from './MoneyText.module.css';

export interface MoneyTextProps {
  agorot: number;
  className?: string;
  'data-testid'?: string;
}

export function MoneyText({ agorot, className, 'data-testid': testId }: MoneyTextProps) {
  return (
    <span
      data-testid={testId}
      className={[styles.money, className].filter(Boolean).join(' ')}
    >
      {Money.format(agorot)}
    </span>
  );
}
