import { route, json, parseIdParam, parseBody, type RouteContext } from '@/lib/http';
import type { AdminCategoryResponse, OkResponse } from '@/lib/contracts/api';
import { updateCategorySchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const PATCH = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  const body = await parseBody(req, updateCategorySchema);
  const category = await services.categories.updateCategory(id, body);
  return json<AdminCategoryResponse>({ category });
});

export const DELETE = route<{ id: string }>(async (req, ctx: RouteContext<{ id: string }>) => {
  await requireAdmin(req);
  const id = await parseIdParam(ctx.params);
  await services.categories.deleteCategory(id);
  return json<OkResponse>({ ok: true });
});
