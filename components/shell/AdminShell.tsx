'use client';

import type { ReactNode } from 'react';
import { BarChart3, ClipboardList, Package, Settings } from 'lucide-react';
import { useAdminNavState } from '@/lib/client/adminNav';
import { useSessionKeepAlive } from '@/lib/client/hooks';
import { SessionProvider } from '@/lib/client/session';
import type { UserDTO } from '@/lib/contracts/api';
import { BottomNav } from './BottomNav';
import { KioskStatusBar } from './KioskStatusBar';
import styles from './Shell.module.css';

function AdminChrome({ children }: { children: ReactNode }) {
  useSessionKeepAlive();
  const { pendingCount } = useAdminNavState();

  return (
    <div className={styles.shell}>
      <div className={styles.stickyTop}>
        <div className={styles.adminBanner}>Kiosk Tamar · צוות</div>
        <KioskStatusBar />
      </div>
      <main className={styles.content}>{children}</main>
      <BottomNav
        items={[
          {
            href: '/admin/manage',
            label: 'ניהול',
            icon: <Settings size={22} aria-hidden="true" />,
          },
          {
            href: '/admin/inventory',
            label: 'מלאי',
            icon: <Package size={22} aria-hidden="true" />,
          },
          {
            href: '/admin/orders',
            label: 'הזמנות',
            icon: <ClipboardList size={22} aria-hidden="true" />,
            badge: pendingCount,
          },
          {
            href: '/admin/stats',
            label: 'סטטיסטיקה',
            icon: <BarChart3 size={22} aria-hidden="true" />,
          },
        ]}
      />
    </div>
  );
}

export function AdminShell({ user, children }: { user: UserDTO; children: ReactNode }) {
  return (
    <SessionProvider user={user}>
      <AdminChrome>{children}</AdminChrome>
    </SessionProvider>
  );
}
