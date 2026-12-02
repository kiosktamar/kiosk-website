import { describe, it, expect, beforeEach } from 'vitest';
import { POST as createOrderRoute } from '@/app/api/orders/route';
import { PATCH as updateOrderStatusRoute } from '@/app/api/admin/orders/[id]/status/route';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';
import { adminCookie, createStudent } from '@/tests/helpers/auth';
import { KioskService } from '@/lib/services/KioskService';
import { OrderService } from '@/lib/services/OrderService';
import { AppError } from '@/lib/errors/AppError';

describe('Run 05 — Inventory deduction, concurrency & open order limits', () => {
  beforeEach(async () => {
    await resetDatabase();
    await testPrisma.kioskSettings.update({
      where: { id: 1 },
      data: { is_open: true, closes_at: null },
    });
  });

  it('12. burger LIMITED with 5: ordering 2 singles + 1 burger combo drops stock to 2', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const burgerCombo = await testPrisma.products.findFirstOrThrow({
      where: { name: 'עסקית המבורגר' },
      include: { combo_components: { orderBy: { sort_order: 'asc' } } },
    });
    const sprite = await testPrisma.products.findFirstOrThrow({ where: { name: 'ספרייט' } });
    const [mainComp, sideComp, drinkComp] = burgerCombo.combo_components;

    await testPrisma.products.update({
      where: { product_id: burger.product_id },
      data: { stock_status: 'LIMITED', stock_count: 5 },
    });

    const res = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: {
        items: [
          { productId: burger.product_id, quantity: 2, paymentMethod: 'CASH' },
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id },
              { componentId: sideComp.component_id },
              { componentId: drinkComp.component_id, productId: sprite.product_id },
            ],
          },
        ],
      },
    });

    expect(res.status).toBe(201);
    const updatedBurger = await testPrisma.products.findUniqueOrThrow({
      where: { product_id: burger.product_id },
    });
    expect(updatedBurger.stock_count).toBe(2);
  });

  it('13. oversell prevention: burger LIMITED with 1, two students order concurrently -> 1 succeeds (201), 1 fails (409), stock is 0', async () => {
    const [s1, s2] = await Promise.all([createStudent(), createStudent()]);
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    await testPrisma.products.update({
      where: { product_id: burger.product_id },
      data: { stock_status: 'LIMITED', stock_count: 1 },
    });

    const [r1, r2] = await Promise.all([
      callRoute(createOrderRoute, {
        method: 'POST',
        url: '/api/orders',
        cookie: s1.cookie,
        body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
      }),
      callRoute(createOrderRoute, {
        method: 'POST',
        url: '/api/orders',
        cookie: s2.cookie,
        body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const failed = r1.status === 409 ? r1 : r2;
    expect(failed.json.error.code).toBe('ITEM_UNAVAILABLE');

    const updatedBurger = await testPrisma.products.findUniqueOrThrow({
      where: { product_id: burger.product_id },
    });
    expect(updatedBurger.stock_count).toBe(0);
    expect(await testPrisma.orders.count()).toBe(1);
  });

  it('14. burger LIMITED with 2, order of 3 -> 409, stock stays 2, no order created', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    await testPrisma.products.update({
      where: { product_id: burger.product_id },
      data: { stock_status: 'LIMITED', stock_count: 2 },
    });

    const res = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 3, paymentMethod: 'CASH' }] },
    });

    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('ITEM_UNAVAILABLE');

    const updatedBurger = await testPrisma.products.findUniqueOrThrow({
      where: { product_id: burger.product_id },
    });
    expect(updatedBurger.stock_count).toBe(2);
    expect(await testPrisma.orders.count()).toBe(0);
  });

  it('14a. concurrent status change via beforeTransaction: IN_STOCK -> OUT_OF_STOCK -> ITEM_UNAVAILABLE, no order', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const kiosk = new KioskService(testPrisma);
    const service = new OrderService(testPrisma, kiosk, {
      beforeTransaction: async () => {
        await testPrisma.products.update({
          where: { product_id: burger.product_id },
          data: { stock_status: 'OUT_OF_STOCK' },
        });
      },
    });

    await expect(
      service.createOrder(student.id, {
        items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }],
      }),
    ).rejects.toMatchObject({ code: 'ITEM_UNAVAILABLE' });

    expect(await testPrisma.orders.count()).toBe(0);
  });

  it('15. order_code collision: retries on first collision, deducts stock once; throws non-AppError after 5 collisions', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    await testPrisma.products.update({
      where: { product_id: burger.product_id },
      data: { stock_status: 'LIMITED', stock_count: 5 },
    });

    const kiosk = new KioskService(testPrisma);

    // Seed an existing order with code 'aaaa'
    const seedOrderSvc = new OrderService(testPrisma, kiosk, { generateCode: () => 'aaaa' });
    await seedOrderSvc.createOrder(student.id, {
      items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }],
    });

    // Next order gets 'aaaa' then 'bbbb'
    let calls = 0;
    const retrySvc = new OrderService(testPrisma, kiosk, {
      generateCode: () => {
        calls++;
        return calls === 1 ? 'aaaa' : 'bbbb';
      },
    });

    const retryRes = await retrySvc.createOrder(student.id, {
      items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }],
    });
    expect(retryRes.order.code).toBe('bbbb');

    let burgerRow = await testPrisma.products.findUniqueOrThrow({
      where: { product_id: burger.product_id },
    });
    expect(burgerRow.stock_count).toBe(3);

    // Create a second student so open order limit (2) does not trigger first
    const student2 = await createStudent();
    const alwaysCollideSvc = new OrderService(testPrisma, kiosk, {
      generateCode: () => 'aaaa',
    });

    let caughtErr: unknown;
    try {
      await alwaysCollideSvc.createOrder(student2.id, {
        items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }],
      });
    } catch (e) {
      caughtErr = e;
    }

    expect(caughtErr).toBeInstanceOf(Error);
    expect(caughtErr).not.toBeInstanceOf(AppError);

    burgerRow = await testPrisma.products.findUniqueOrThrow({
      where: { product_id: burger.product_id },
    });
    expect(burgerRow.stock_count).toBe(3);
  });

  it('16. open orders limit: 3rd order returns 409 TOO_MANY_OPEN_ORDERS (max=2); after PAID, can order again', async () => {
    const student = await createStudent();
    const adminTok = await adminCookie();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const r1 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    expect(r1.status).toBe(201);

    const r2 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    expect(r2.status).toBe(201);

    const r3 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    expect(r3.status).toBe(409);
    expect(r3.json.error.code).toBe('TOO_MANY_OPEN_ORDERS');
    expect(r3.json.error.details.max).toBe(2);

    // Transition order 1 to READY -> PAID
    const order1Id = r1.json.order.id;
    await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${order1Id}/status`,
      cookie: adminTok,
      params: { id: String(order1Id) },
      body: { to: 'READY' },
    });
    await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${order1Id}/status`,
      cookie: adminTok,
      params: { id: String(order1Id) },
      body: { to: 'PAID' },
    });

    const r4 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    expect(r4.status).toBe(201);
  });

  it('17. concurrent open order limit: student has 1 open order and sends 2 concurrently -> exactly 1 succeeds', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const first = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    expect(first.status).toBe(201);

    const [p1, p2] = await Promise.all([
      callRoute(createOrderRoute, {
        method: 'POST',
        url: '/api/orders',
        cookie: student.cookie,
        body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
      }),
      callRoute(createOrderRoute, {
        method: 'POST',
        url: '/api/orders',
        cookie: student.cookie,
        body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
      }),
    ]);

    const statuses = [p1.status, p2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const failed = p1.status === 409 ? p1 : p2;
    expect(failed.json.error.code).toBe('TOO_MANY_OPEN_ORDERS');
  });
});
