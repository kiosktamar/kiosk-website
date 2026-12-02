import { route, json, parseBody } from '@/lib/http';
import type { CreateOrderResponse } from '@/lib/contracts/api';
import { createOrderSchema } from '@/lib/validation';
import { requireStudent } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const POST = route(async (req) => {
  const student = await requireStudent(req);
  const body = await parseBody(req, createOrderSchema);
  const res = await services.orders.createOrder(student.id, body);
  return json<CreateOrderResponse>(res, 201);
});
