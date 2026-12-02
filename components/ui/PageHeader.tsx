import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

export interface PageHeaderProps {
  title: string;
  actions?: ReactNode;
  'data-testid'?: string;
}

export function PageHeader({ title, actions, 'data-testid': testId }: PageHeaderProps) {
  return (
    <header className={styles.header} data-testid={testId}>
      <h1 className={styles.title}>{title}</h1>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}
