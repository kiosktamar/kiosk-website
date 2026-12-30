// lib/services/StatsService.ts — order statistics and top products queries.

import { Prisma } from '@/lib/db';
import type {
  SalesReportQuery,
  SalesReportResponse,
  SalesReportSort,
  StatsDayDTO,
  StatsResponse,
} from '@/lib/contracts/api';
import { STATS_DAILY_DAYS, STATS_TOP_DAYS } from '@/lib/contracts/limits';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import { BaseService } from './BaseService';

type DailyRow = {
  day: string;
  orders: number;
  vouchers: number;
  cash_agorot: number;
  avg_prep_min: number | null;
};

type TopProductRow = {
  product_name: string;
  units: number;
  revenue_agorot: number;
};

type SalesReportRow = {
  product_id: number;
  product_name: string;
  category_name: string;
  orders: number;
  students: number;
  units: number;
  revenue_agorot: number;
};

// ORDER BY cannot be a query parameter, so the client's choice only selects one of these constants.
const SALES_REPORT_ORDER: Record<SalesReportSort, Prisma.Sql> = {
  UNITS: Prisma.sql`units DESC, s.product_name ASC`,
  REVENUE: Prisma.sql`revenue_agorot DESC, s.product_name ASC`,
  NAME: Prisma.sql`s.product_name ASC`,
};

export class StatsService extends BaseService {
  /**
   * Sales per product, filtered and sorted by the manager's choice.
   * The "SalesLines" view joins Orders, OrderItems, Products and Categories.
   */
  async getSalesReport(query: SalesReportQuery, now: Date = new Date()): Promise<SalesReportResponse> {
    const since = new Date(now.getTime() - query.days * 24 * 60 * 60 * 1000);
    const byCategory =
      query.categoryId === undefined ? Prisma.empty : Prisma.sql`AND s.category_id = ${query.categoryId}`;
    // Escape LIKE wildcards so the search text is matched literally; the pattern itself is a bound parameter.
    const namePattern = '%' + (query.search ?? '').replace(/[\\%_]/g, '\\$&') + '%';
    const byName = query.search ? Prisma.sql`AND s.product_name ILIKE ${namePattern}` : Prisma.empty;

    const rows = await this.db.$queryRaw<SalesReportRow[]>`
      SELECT s.product_id,
             s.product_name,
             s.category_name,
             COUNT(DISTINCT s.order_id)::int AS orders,
             COUNT(DISTINCT s.user_id)::int  AS students,
             SUM(s.quantity)::int            AS units,
             SUM(s.line_total_agorot)::int   AS revenue_agorot
      FROM "SalesLines" s
      WHERE s.created_at >= ${since}
        ${byCategory}
        ${byName}
      GROUP BY s.product_id, s.product_name, s.category_name
      ORDER BY ${SALES_REPORT_ORDER[query.sort]}
    `;

    return {
      rows: rows.map((r) => ({
        productId: r.product_id,
        productName: r.product_name,
        categoryName: r.category_name,
        orders: r.orders,
        students: r.students,
        units: r.units,
        revenueAgorot: r.revenue_agorot,
      })),
      totalUnits: rows.reduce((sum, r) => sum + r.units, 0),
      totalRevenueAgorot: rows.reduce((sum, r) => sum + r.revenue_agorot, 0),
    };
  }

  async getStats(now: Date = new Date()): Promise<StatsResponse> {
    const dayMs = 24 * 60 * 60 * 1000;
    const since14 = new Date(now.getTime() - STATS_DAILY_DAYS * dayMs);
    const since7 = new Date(now.getTime() - STATS_TOP_DAYS * dayMs);

    const [dailyRows, topRows] = await Promise.all([
      this.db.$queryRaw<DailyRow[]>`
        SELECT to_char((o.created_at AT TIME ZONE 'Asia/Jerusalem')::date, 'YYYY-MM-DD') AS day,
               COUNT(*)::int                                   AS orders,
               COALESCE(SUM(o.voucher_count), 0)::int          AS vouchers,
               COALESCE(SUM(o.cash_due_agorot), 0)::int        AS cash_agorot,
               ROUND(AVG(EXTRACT(EPOCH FROM (o.ready_at - o.created_at)) / 60)::numeric, 1)::float8
                                                               AS avg_prep_min
        FROM "Orders" o
        WHERE o.status = 'PAID'
          AND o.created_at >= ${since14}
        GROUP BY day
        ORDER BY day DESC
      `,
      this.db.$queryRaw<TopProductRow[]>`
        SELECT oi.product_name,
               SUM(oi.quantity)::int          AS units,
               SUM(oi.line_total_agorot)::int AS revenue_agorot
        FROM "OrderItems" oi
        JOIN "Orders" o ON o.order_id = oi.order_id
        WHERE o.status = 'PAID'
          AND o.created_at >= ${since7}
          AND oi.parent_item_id IS NULL
        GROUP BY oi.product_name
        ORDER BY units DESC, oi.product_name ASC
        LIMIT 5
      `,
    ]);

    const daily: StatsDayDTO[] = dailyRows.map((r) => ({
      date: r.day,
      orders: Number(r.orders),
      vouchers: Number(r.vouchers),
      cashAgorot: Number(r.cash_agorot),
      avgPrepMinutes: r.avg_prep_min === null ? null : Number(r.avg_prep_min),
    }));

    const todayKey = IsraelTime.dateKey(now);
    const today: StatsDayDTO =
      daily.find((d) => d.date === todayKey) ?? {
        date: todayKey,
        orders: 0,
        vouchers: 0,
        cashAgorot: 0,
        avgPrepMinutes: null,
      };

    const topProducts = topRows.map((r) => ({
      productName: r.product_name,
      units: Number(r.units),
      revenueAgorot: Number(r.revenue_agorot),
    }));

    return {
      today,
      topProducts,
      daily,
    };
  }
}
