import { route, json, parseBody } from '@/lib/http';
import type { AdminToppingResponse } from '@/lib/contracts/api';
import { createToppingSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const POST = route(async (req) => {
  await requireAdmin(req);
  const body = await parseBody(req, createToppingSchema);
  const topping = await services.inventory.createTopping(body);
  return json<AdminToppingResponse>({ topping }, 201);
});

