'use client';

import { useKioskStatus } from '@/lib/client/hooks';
import { KIOSK_LABEL } from '@/lib/contracts/labels';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import styles from './KioskStatusBar.module.css';

export interface KioskStatusBarProps {
  showClosedNotice?: boolean;
  className?: string;
}

export function KioskStatusBar({ showClosedNotice = false, className }: KioskStatusBarProps) {
  const { data, isPending } = useKioskStatus();

  let statusClass = styles.loading;
  let label = 'בודק את מצב הקיוסק...';

  if (data) {
    if (!data.open) {
      statusClass = styles.closed;
      label = KIOSK_LABEL.CLOSED;
    } else if (data.closesAt) {
      statusClass = styles.warning;
      label = `${KIOSK_LABEL.OPEN_UNTIL} ${IsraelTime.formatTime(data.closesAt)}`;
    } else {
      statusClass = styles.open;
      label = KIOSK_LABEL.OPEN;
    }
  } else if (!isPending) {
    statusClass = styles.loading;
    label = 'מצב הקיוסק לא זמין';
  }

  return (
    <div className={[styles.wrapper, className].filter(Boolean).join(' ')}>
      <div
        role="status"
        aria-live="polite"
        data-testid="lblKioskStatus"
        className={[styles.bar, statusClass].join(' ')}
      >
        {label}
      </div>
      {showClosedNotice && data && !data.open ? (
        <div className={styles.closedNotice}>
          הקיוסק סגור כרגע. אפשר לעיין בתפריט, אבל לא להזמין
        </div>
      ) : null}
    </div>
  );
}
