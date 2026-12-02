import { route, json } from '@/lib/http';
import type { AdminOrdersResponse } from '@/lib/contracts/api';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireAdmin(req);
  const res = await services.orders.getOpenOrders();
  return json<AdminOrdersResponse>(res);
});
