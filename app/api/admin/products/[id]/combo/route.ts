import { route, json, parseIdParam, parseBody, type RouteContext } from '@/lib/http';
import type { AdminProductResponse } from '@/lib/contracts/api';
import { setComboComponentsSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const PUT = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  const body = await parseBody(req, setComboComponentsSchema);
  const product = await services.inventory.setComboComponents(id, body);
  return json<AdminProductResponse>({ product });
});

