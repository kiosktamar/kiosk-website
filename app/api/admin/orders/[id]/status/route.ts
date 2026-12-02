import { route, json, parseIdParam, parseBody, type RouteContext } from '@/lib/http';
import type { UpdateOrderStatusResponse } from '@/lib/contracts/api';
import { updateOrderStatusSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const PATCH = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  const body = await parseBody(req, updateOrderStatusSchema);
  const res = await services.orders.updateStatus(id, body.to);
  return json<UpdateOrderStatusResponse>(res);
});
