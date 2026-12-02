'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import styles from './BottomNav.module.css';

export interface BottomNavItem {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number;
  dot?: boolean;
}

export interface BottomNavProps {
  items: readonly BottomNavItem[];
}

export function BottomNav({ items }: BottomNavProps) {
  const pathname = usePathname();

  return (
    <nav aria-label="ניווט ראשי" data-testid="gridPageMenu" className={styles.nav}>
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={[styles.tab, active ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            <span className={styles.iconWrap}>
              {item.icon}
              {typeof item.badge === 'number' && item.badge > 0 ? (
                <span className={styles.badge} aria-label={`${item.badge} פריטים`}>
                  {item.badge}
                </span>
              ) : null}
              {item.dot ? <span className={styles.dot} aria-label="יש עדכון" /> : null}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
