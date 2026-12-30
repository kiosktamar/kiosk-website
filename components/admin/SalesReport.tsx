'use client';

import { useState, type FormEvent } from 'react';
import { Button, Card, EmptyState, ErrorState, Skeleton, TextField } from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { salesReportFileUrl, useAdminProducts, useSalesReport } from '@/lib/client/adminQueries';
import type { SalesReportQuery, SalesReportSort } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { REPORT_SEARCH_MAX } from '@/lib/contracts/limits';
import { Money } from '@/lib/domain/Money';
import styles from './StatsView.module.css';

const DAYS_OPTIONS = [
  { value: 1, label: '24 השעות האחרונות' },
  { value: 7, label: '7 ימים' },
  { value: 30, label: '30 ימים' },
  { value: 365, label: 'שנה' },
];

const SORT_OPTIONS: { value: SalesReportSort; label: string }[] = [
  { value: 'UNITS', label: 'יחידות' },
  { value: 'REVENUE', label: 'הכנסה' },
  { value: 'NAME', label: 'שם' },
];

/** Sales per product. Every filter becomes part of the SQL query on the server. */
export function SalesReport() {
  const [query, setQuery] = useState<SalesReportQuery>({ days: 30, sort: 'UNITS' });
  const [searchInput, setSearchInput] = useState('');
  const productsQuery = useAdminProducts();
  const report = useSalesReport(query);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setQuery((prev) => ({ ...prev, search: searchInput.trim() || undefined }));
  };

  return (
    <Card>
      <h2 className={styles.sectionTitle}>דוח מכירות לפי מוצר</h2>

      <form className={styles.filters} onSubmit={handleSearch}>
        <label className={styles.filter}>
          תקופה
          <select
            className={styles.select}
            value={query.days}
            onChange={(e) => setQuery((prev) => ({ ...prev, days: Number(e.target.value) }))}
            data-testid="selReportDays"
          >
            {DAYS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.filter}>
          קטגוריה
          <select
            className={styles.select}
            value={query.categoryId ?? ''}
            onChange={(e) =>
              setQuery((prev) => ({
                ...prev,
                categoryId: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
            data-testid="selReportCategory"
          >
            <option value="">כל הקטגוריות</option>
            {productsQuery.data?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.filter}>
          מיון לפי
          <select
            className={styles.select}
            value={query.sort}
            onChange={(e) => setQuery((prev) => ({ ...prev, sort: e.target.value as SalesReportSort }))}
            data-testid="selReportSort"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <TextField
          label="חיפוש מוצר"
          value={searchInput}
          maxLength={REPORT_SEARCH_MAX}
          onChange={(e) => setSearchInput(e.target.value)}
          data-testid="txtReportSearch"
        />
        <Button type="submit" variant="secondary" loading={report.isFetching}>
          חיפוש
        </Button>
      </form>

      {report.isPending ? (
        <Skeleton variant="card" />
      ) : report.isError ? (
        <ErrorState
          message={report.error instanceof ApiError ? report.error.message : SERVER_ERRORS.INTERNAL.message}
          onRetry={() => void report.refetch()}
        />
      ) : report.data.rows.length === 0 ? (
        <EmptyState title="אין מכירות שמתאימות לסינון" />
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="tableSalesReport">
              <thead>
                <tr>
                  <th>מוצר</th>
                  <th>קטגוריה</th>
                  <th>הזמנות</th>
                  <th>תלמידים</th>
                  <th>יחידות</th>
                  <th>הכנסה</th>
                </tr>
              </thead>
              <tbody>
                {report.data.rows.map((row) => (
                  <tr key={row.productId}>
                    <td>{row.productName}</td>
                    <td>{row.categoryName}</td>
                    <td>{row.orders}</td>
                    <td>{row.students}</td>
                    <td>{row.units}</td>
                    <td>{Money.format(row.revenueAgorot)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={4}>סה&quot;כ</th>
                  <th>{report.data.totalUnits}</th>
                  <th>{Money.format(report.data.totalRevenueAgorot)}</th>
                </tr>
              </tfoot>
            </table>
          </div>
          <a
            className={styles.download}
            href={salesReportFileUrl(query)}
            download
            data-testid="lnkReportFile"
          >
            הורדת הדוח כקובץ לאקסל
          </a>
        </>
      )}
    </Card>
  );
}
