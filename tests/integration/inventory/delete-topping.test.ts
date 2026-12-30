import { beforeEach, describe, expect, it } from 'vitest';
import { DELETE as deleteToppingRoute } from '@/app/api/admin/toppings/[id]/route';
import { adminCookie, createStudent } from '@/tests/helpers/auth';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';

describe('DELETE /api/admin/toppings/[id]', () => {
  let cookie: string;
  const remove = (id: number) =>
    callRoute(deleteToppingRoute, {
      method: 'DELETE',
      url: `/api/admin/toppings/${id}`,
      params: { id: String(id) },
      cookie,
    });

  beforeEach(async () => {
    await resetDatabase();
    cookie = await adminCookie();
  });

  it('deletes the topping and its product assignments; a second delete is 404', async () => {
    const link = await testPrisma.productToppings.findFirstOrThrow();
    expect((await remove(link.topping_id)).status).toBe(200);
    expect(await testPrisma.toppings.count({ where: { topping_id: link.topping_id } })).toBe(0);
    expect(await testPrisma.productToppings.count({ where: { topping_id: link.topping_id } })).toBe(0);
    expect((await remove(link.topping_id)).status).toBe(404);
  });

  it('refuses to delete a topping that appears in an order', async () => {
    const student = await createStudent();
    const link = await testPrisma.productToppings.findFirstOrThrow({ include: { topping: true } });
    await testPrisma.orders.create({
      data: {
        order_code: 'dlt2',
        user_id: student.id,
        total_agorot: 1000,
        cash_due_agorot: 1000,
        voucher_count: 0,
        items: {
          create: {
            product_id: link.product_id,
            product_name: 'x',
            unit_price_agorot: 1000,
            quantity: 1,
            payment_method: 'CASH',
            line_total_agorot: 1000,
            toppings: {
              create: { topping_id: link.topping_id, topping_name: link.topping.name, extra_price_agorot: 0 },
            },
          },
        },
      },
    });

    const res = await remove(link.topping_id);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('TOPPING_IN_USE');
    expect(await testPrisma.toppings.count({ where: { topping_id: link.topping_id } })).toBe(1);
  });
});
