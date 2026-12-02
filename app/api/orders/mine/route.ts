import { route, json } from '@/lib/http';
import type { MyOrdersResponse } from '@/lib/contracts/api';
import { requireStudent } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const student = await requireStudent(req);
  const res = await services.orders.getMyOrders(student.id);
  return json<MyOrdersResponse>(res);
});
