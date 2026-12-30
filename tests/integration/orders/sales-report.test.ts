import { beforeAll, describe, expect, it } from 'vitest';
import { GET as salesReportRoute } from '@/app/api/admin/stats/sales/route';
import type { SalesReportResponse } from '@/lib/contracts/api';
import { adminCookie, createStudent } from '@/tests/helpers/auth';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';

describe('GET /api/admin/stats/sales', () => {
  let cookie: string;
  let drinksId: number;

  const report = async (params: Record<string, string>) => {
    const res = await callRoute(salesReportRoute, {
      method: 'GET',
      url: `/api/admin/stats/sales?${new URLSearchParams(params)}`,
      cookie,
    });
    expect(res.status).toBe(200);
    return res.json as SalesReportResponse;
  };
  const names = (r: SalesReportResponse) => r.rows.map((row) => row.productName);

  beforeAll(async () => {
    await resetDatabase();
    cookie = await adminCookie();
    const [a, b] = [await createStudent(), await createStudent()];
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });
    drinksId = cola.category_id;

    const order = (code: string, userId: number, daysAgo: number, status: 'PAID' | 'PENDING', colas: number) => {
      const created = new Date(Date.now() - daysAgo * 86_400_000);
      const line = (p: typeof cola, quantity: number) => ({
        product_id: p.product_id,
        product_name: p.name,
        unit_price_agorot: p.price_agorot,
        quantity,
        payment_method: 'CASH' as const,
        line_total_agorot: p.price_agorot * quantity,
      });
      const items = [line(cola, colas), line(burger, 1)];
      const total = items.reduce((sum, i) => sum + i.line_total_agorot, 0);
      return testPrisma.orders.create({
        data: {
          order_code: code,
          user_id: userId,
          status,
          total_agorot: total,
          cash_due_agorot: total,
          voucher_count: 0,
          created_at: created,
          closed_at: status === 'PAID' ? created : null,
          items: { create: items },
        },
      });
    };
    await order('aaa2', a.id, 2, 'PAID', 3);
    await order('aaa3', b.id, 2, 'PAID', 1);
    await order('aaa4', a.id, 20, 'PAID', 5);
    await order('aaa5', a.id, 1, 'PENDING', 4);
  });

  it('groups paid sales per product across the joined tables', async () => {
    const res = await report({ days: '7', sort: 'UNITS' });
    expect(names(res)).toEqual(['קולה', 'המבורגר']);
    expect(res.rows[0]).toMatchObject({ categoryName: 'שתייה', orders: 2, students: 2, units: 4 });
    expect(res.totalUnits).toBe(6);
    expect(res.totalRevenueAgorot).toBe(res.rows[0].revenueAgorot + res.rows[1].revenueAgorot);
  });

  it('applies period, category, search and sort', async () => {
    expect((await report({ days: '30', sort: 'UNITS' })).rows[0].units).toBe(9);
    expect(names(await report({ days: '7', sort: 'REVENUE' }))[0]).toBe('המבורגר');
    expect(names(await report({ days: '7', sort: 'NAME' }))[0]).toBe('המבורגר');
    expect(names(await report({ days: '7', sort: 'UNITS', categoryId: String(drinksId) }))).toEqual(['קולה']);
    expect(names(await report({ days: '7', sort: 'UNITS', search: 'המב' }))).toEqual(['המבורגר']);
  });

  it('treats search text as data: wildcards and SQL do not match', async () => {
    for (const search of ['%', '_', '\\', "' OR 1=1 --"]) {
      expect(names(await report({ days: '30', sort: 'UNITS', search }))).toEqual([]);
    }
  });

  it.each([{ days: '0', sort: 'UNITS' }, { days: '7', sort: 'units; DROP' }, { sort: 'UNITS' }])(
    'rejects invalid filters %o',
    async (params) => {
      const res = await callRoute(salesReportRoute, {
        method: 'GET',
        url: `/api/admin/stats/sales?${new URLSearchParams(params as Record<string, string>)}`,
        cookie,
      });
      expect(res.status).toBe(400);
    },
  );
});
