import { route, json, parseIdParam, parseBody, type RouteContext } from '@/lib/http';
import type { AdminToppingResponse, OkResponse } from '@/lib/contracts/api';
import { updateToppingSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const PATCH = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  const body = await parseBody(req, updateToppingSchema);
  const topping = await services.inventory.updateTopping(id, body);
  return json<AdminToppingResponse>({ topping });
});

export const DELETE = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  await services.inventory.deleteTopping(id);
  return json<OkResponse>({ ok: true });
});
