'use client';

import type { ReactNode } from 'react';
import { ClipboardList, ShoppingCart, User, UtensilsCrossed } from 'lucide-react';
import { useSessionKeepAlive } from '@/lib/client/hooks';
import { SessionProvider } from '@/lib/client/session';
import { useStudentNavState } from '@/lib/client/studentNav';
import type { UserDTO } from '@/lib/contracts/api';
import { BottomNav } from './BottomNav';
import { KioskStatusBar } from './KioskStatusBar';
import styles from './Shell.module.css';

function StudentChrome({ children }: { children: ReactNode }) {
  useSessionKeepAlive();
  const { cartUnits, hasReadyOrder } = useStudentNavState();

  return (
    <div className={styles.shell}>
      <div className={styles.stickyTop}>
        <KioskStatusBar showClosedNotice />
      </div>
      <main className={styles.content}>{children}</main>
      <BottomNav
        items={[
          {
            href: '/menu',
            label: 'תפריט',
            icon: <UtensilsCrossed size={22} aria-hidden="true" />,
          },
          {
            href: '/cart',
            label: 'עגלה',
            icon: <ShoppingCart size={22} aria-hidden="true" />,
            badge: cartUnits,
          },
          {
            href: '/orders',
            label: 'ההזמנות שלי',
            icon: <ClipboardList size={22} aria-hidden="true" />,
            dot: hasReadyOrder,
          },
          {
            href: '/account',
            label: 'חשבון',
            icon: <User size={22} aria-hidden="true" />,
          },
        ]}
      />
    </div>
  );
}

export function StudentShell({ user, children }: { user: UserDTO; children: ReactNode }) {
  return (
    <SessionProvider user={user}>
      <StudentChrome>{children}</StudentChrome>
    </SessionProvider>
  );
}
