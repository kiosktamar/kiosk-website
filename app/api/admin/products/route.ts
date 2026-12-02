import { route, json, parseBody } from '@/lib/http';
import type { AdminProductsResponse, AdminProductResponse } from '@/lib/contracts/api';
import { createProductSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireAdmin(req);
  const result = await services.inventory.getAdminProducts();
  return json<AdminProductsResponse>(result);
});

export const POST = route(async (req) => {
  await requireAdmin(req);
  const body = await parseBody(req, createProductSchema);
  const product = await services.inventory.createProduct(body);
  return json<AdminProductResponse>({ product }, 201);
});

