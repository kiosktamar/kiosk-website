import { route, json, parseBody } from '@/lib/http';
import type { AdminCategoryResponse } from '@/lib/contracts/api';
import { createCategorySchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const POST = route(async (req) => {
  await requireAdmin(req);
  const body = await parseBody(req, createCategorySchema);
  const category = await services.categories.createCategory(body);
  return json<AdminCategoryResponse>({ category }, 201);
});
