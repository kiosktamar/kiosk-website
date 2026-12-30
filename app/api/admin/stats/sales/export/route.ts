import { route, parseQuery } from '@/lib/http';
import { salesReportQuerySchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { CsvFile } from '@/lib/domain/CsvFile';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

/** Sends the sales report, with the same filters as the screen, as a downloadable file. */
export const GET = route(async (req) => {
  await requireAdmin(req);
  const query = parseQuery(req, salesReportQuerySchema);
  const { rows } = await services.stats.getSalesReport(query);
  const csv = CsvFile.build(
    ['מוצר', 'קטגוריה', 'הזמנות', 'תלמידים', 'יחידות', 'הכנסה (₪)'],
    rows.map((r) => [r.productName, r.categoryName, r.orders, r.students, r.units, r.revenueAgorot / 100]),
  );
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="sales-${IsraelTime.dateKey(new Date())}.csv"`,
    },
  });
});
