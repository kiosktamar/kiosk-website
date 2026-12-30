import { route, json, parseIdParam, parseBody, type RouteContext } from '@/lib/http';
import type { AdminProductResponse, OkResponse } from '@/lib/contracts/api';
import { updateProductSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const PATCH = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  const body = await parseBody(req, updateProductSchema);
  const product = await services.inventory.updateProduct(id, body);
  return json<AdminProductResponse>({ product });
});


export const DELETE = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  await services.inventory.deleteProduct(id);
  return json<OkResponse>({ ok: true });
});
