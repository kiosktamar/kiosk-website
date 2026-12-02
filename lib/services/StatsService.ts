// lib/services/StatsService.ts — order statistics and top products queries.

import type { Db } from '@/lib/db';
import type { StatsDayDTO, StatsResponse } from '@/lib/contracts/api';
import { STATS_DAILY_DAYS, STATS_TOP_DAYS } from '@/lib/contracts/limits';
import { IsraelTime } from '@/lib/domain/IsraelTime';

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

export class StatsService {
  constructor(private readonly db: Db) {}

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
