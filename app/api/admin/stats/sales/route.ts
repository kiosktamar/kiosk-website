import { route, json, parseQuery } from '@/lib/http';
import type { SalesReportResponse } from '@/lib/contracts/api';
import { salesReportQuerySchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireAdmin(req);
  const query = parseQuery(req, salesReportQuerySchema);
  const report = await services.stats.getSalesReport(query);
  return json<SalesReportResponse>(report);
});
