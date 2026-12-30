'use client';

import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { useAdminStats } from '@/lib/client/adminQueries';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { Money } from '@/lib/domain/Money';
import { SalesReport } from './SalesReport';
import styles from './StatsView.module.css';

function formatDayMonth(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatPrepMinutes(minutes: number | null): string {
  return minutes !== null ? `${minutes} דק'` : '—';
}

export function StatsView() {
  const statsQuery = useAdminStats();

  if (statsQuery.isPending) {
    return (
      <div className={styles.stack}>
        <Skeleton variant="card" count={4} />
      </div>
    );
  }

  if (statsQuery.isError) {
    return (
      <ErrorState
        message={
          statsQuery.error instanceof ApiError
            ? statsQuery.error.message
            : SERVER_ERRORS.INTERNAL.message
        }
        onRetry={() => void statsQuery.refetch()}
      />
    );
  }

  const { today, topProducts, daily } = statsQuery.data;
  const isEmpty = today.orders === 0 && topProducts.length === 0 && daily.length === 0;

  if (isEmpty) {
    return (
      <div className={styles.stack}>
        <p className={styles.note}>הנתונים כוללים הזמנות ששולמו בלבד</p>
        <EmptyState title="אין עדיין הזמנות ששולמו" />
        <SalesReport />
      </div>
    );
  }

  return (
    <div className={styles.stack}>
      <p className={styles.note}>הנתונים כוללים הזמנות ששולמו בלבד</p>

      <div className={styles.cardsGrid} data-testid="cardsToday">
        <Card>
          <p className={styles.statLabel}>הזמנות היום</p>
          <p className={styles.statValue}>{today.orders}</p>
        </Card>
        <Card>
          <p className={styles.statLabel}>סה&quot;כ מזומן</p>
          <p className={styles.statValue}>{Money.format(today.cashAgorot)}</p>
        </Card>
        <Card>
          <p className={styles.statLabel}>שוברים</p>
          <p className={styles.statValue}>{today.vouchers}</p>
        </Card>
        <Card>
          <p className={styles.statLabel}>זמן הכנה ממוצע</p>
          <p className={styles.statValue}>{formatPrepMinutes(today.avgPrepMinutes)}</p>
        </Card>
      </div>

      <Card>
        <h2 className={styles.sectionTitle}>המוצרים המובילים (7 ימים)</h2>
        {topProducts.length === 0 ? (
          <EmptyState title="אין עדיין הזמנות ששולמו" />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="tableTopProducts">
              <thead>
                <tr>
                  <th>דירוג</th>
                  <th>שם</th>
                  <th>יחידות</th>
                  <th>הכנסה</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.map((item, idx) => (
                  <tr key={item.productName}>
                    <td>{idx + 1}</td>
                    <td>{item.productName}</td>
                    <td>{item.units}</td>
                    <td>{Money.format(item.revenueAgorot)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className={styles.sectionTitle}>14 הימים האחרונים</h2>
        {daily.length === 0 ? (
          <EmptyState title="אין עדיין הזמנות ששולמו" />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="tableDaily">
              <thead>
                <tr>
                  <th>תאריך</th>
                  <th>הזמנות</th>
                  <th>שוברים</th>
                  <th>מזומן</th>
                  <th>זמן הכנה ממוצע</th>
                </tr>
              </thead>
              <tbody>
                {daily.map((row) => (
                  <tr key={row.date}>
                    <td>{formatDayMonth(row.date)}</td>
                    <td>{row.orders}</td>
                    <td>{row.vouchers}</td>
                    <td>{Money.format(row.cashAgorot)}</td>
                    <td>{formatPrepMinutes(row.avgPrepMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SalesReport />
    </div>
  );
}
