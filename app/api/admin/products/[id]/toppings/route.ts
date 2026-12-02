import { route, json, parseIdParam, parseBody, type RouteContext } from '@/lib/http';
import type { AdminProductResponse } from '@/lib/contracts/api';
import { setProductToppingsSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const PUT = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  const body = await parseBody(req, setProductToppingsSchema);
  const product = await services.inventory.setProductToppings(id, body.toppingIds);
  return json<AdminProductResponse>({ product });
});

