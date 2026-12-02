import { describe, it, expect, beforeEach } from 'vitest';
import { POST as createOrderRoute } from '@/app/api/orders/route';
import { GET as getMyOrdersRoute } from '@/app/api/orders/mine/route';
import { GET as getAdminOrdersRoute } from '@/app/api/admin/orders/route';
import { PATCH as updateOrderStatusRoute } from '@/app/api/admin/orders/[id]/status/route';
import { GET as getStatsRoute } from '@/app/api/admin/stats/route';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';
import { adminCookie, createStudent } from '@/tests/helpers/auth';

describe('Run 05 — Order lists, permissions & status lifecycle', () => {
  let adminTok: string;

  beforeEach(async () => {
    await resetDatabase();
    await testPrisma.kioskSettings.update({
      where: { id: 1 },
      data: { is_open: true, closes_at: null },
    });
    adminTok = await adminCookie();
  });

  it('18. student isolation: two students see only their own orders in GET /api/orders/mine', async () => {
    const [s1, s2] = await Promise.all([createStudent(), createStudent()]);
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });

    const o1 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: s1.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    const o2 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: s2.cookie,
      body: { items: [{ productId: cola.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });

    const m1 = await callRoute(getMyOrdersRoute, {
      method: 'GET',
      url: '/api/orders/mine',
      cookie: s1.cookie,
    });
    expect(m1.status).toBe(200);
    expect(m1.json.open).toHaveLength(1);
    expect(m1.json.open[0].id).toBe(o1.json.order.id);

    const m2 = await callRoute(getMyOrdersRoute, {
      method: 'GET',
      url: '/api/orders/mine',
      cookie: s2.cookie,
    });
    expect(m2.status).toBe(200);
    expect(m2.json.open).toHaveLength(1);
    expect(m2.json.open[0].id).toBe(o2.json.order.id);
  });

  it('19. recentClosed is limited to 10 items sorted by closedAt descending', async () => {
    const student = await createStudent();
    const baseTime = Date.now() - 20 * 60 * 1000;

    for (let i = 1; i <= 12; i++) {
      await testPrisma.orders.create({
        data: {
          order_code: `23${String(i).padStart(2, '0').replace(/0/g, 'a').replace(/1/g, 'b')}`,
          user_id: student.id,
          status: i % 2 === 0 ? 'PAID' : 'CANCELED',
          total_agorot: 1000,
          cash_due_agorot: 1000,
          voucher_count: 0,
          created_at: new Date(baseTime + i * 1000),
          closed_at: new Date(baseTime + i * 60_000),
        },
      });
    }

    const res = await callRoute(getMyOrdersRoute, {
      method: 'GET',
      url: '/api/orders/mine',
      cookie: student.cookie,
    });

    expect(res.status).toBe(200);
    expect(res.json.recentClosed).toHaveLength(10);

    for (let i = 0; i < res.json.recentClosed.length - 1; i++) {
      const curr = new Date(res.json.recentClosed[i].closedAt).getTime();
      const next = new Date(res.json.recentClosed[i + 1].closedAt).getTime();
      expect(curr).toBeGreaterThan(next);
    }
  });

  it('20. GET /api/admin/orders returns only PENDING & READY oldest first with student name', async () => {
    const s1 = await createStudent({ fullName: 'תלמיד ראשון' });
    const s2 = await createStudent({ fullName: 'תלמיד שני' });

    await testPrisma.orders.createMany({
      data: [
        {
          order_code: 'aaaa',
          user_id: s1.id,
          status: 'PENDING',
          total_agorot: 2500,
          cash_due_agorot: 2500,
          voucher_count: 0,
          created_at: new Date('2026-10-21T08:00:00Z'),
        },
        {
          order_code: 'bbbb',
          user_id: s2.id,
          status: 'READY',
          total_agorot: 1800,
          cash_due_agorot: 1800,
          voucher_count: 0,
          created_at: new Date('2026-10-21T08:05:00Z'),
          ready_at: new Date('2026-10-21T08:07:00Z'),
        },
        {
          order_code: 'cccc',
          user_id: s1.id,
          status: 'PAID',
          total_agorot: 1000,
          cash_due_agorot: 1000,
          voucher_count: 0,
          created_at: new Date('2026-10-21T07:50:00Z'),
          closed_at: new Date('2026-10-21T07:55:00Z'),
        },
        {
          order_code: 'dddd',
          user_id: s2.id,
          status: 'CANCELED',
          total_agorot: 1000,
          cash_due_agorot: 1000,
          voucher_count: 0,
          created_at: new Date('2026-10-21T07:52:00Z'),
          closed_at: new Date('2026-10-21T07:54:00Z'),
        },
      ],
    });

    const res = await callRoute(getAdminOrdersRoute, {
      method: 'GET',
      url: '/api/admin/orders',
      cookie: adminTok,
    });

    expect(res.status).toBe(200);
    expect(res.json.orders).toHaveLength(2);
    expect(res.json.orders[0].code).toBe('aaaa');
    expect(res.json.orders[0].student).toEqual({ id: s1.id, fullName: 'תלמיד ראשון' });
    expect(res.json.orders[1].code).toBe('bbbb');
    expect(res.json.orders[1].student).toEqual({ id: s2.id, fullName: 'תלמיד שני' });
  });

  it('21. authorization: admin -> POST /api/orders 403; student -> /api/admin/orders* & stats 403; guest -> 401', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const adminCreate = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: adminTok,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    expect(adminCreate.status).toBe(403);

    const guestCreate = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    expect(guestCreate.status).toBe(401);

    const guestMine = await callRoute(getMyOrdersRoute, {
      method: 'GET',
      url: '/api/orders/mine',
    });
    expect(guestMine.status).toBe(401);

    const studentAdminOrders = await callRoute(getAdminOrdersRoute, {
      method: 'GET',
      url: '/api/admin/orders',
      cookie: student.cookie,
    });
    expect(studentAdminOrders.status).toBe(403);

    const guestAdminOrders = await callRoute(getAdminOrdersRoute, {
      method: 'GET',
      url: '/api/admin/orders',
    });
    expect(guestAdminOrders.status).toBe(401);

    const studentPatchStatus = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: '/api/admin/orders/1/status',
      cookie: student.cookie,
      params: { id: '1' },
      body: { to: 'READY' },
    });
    expect(studentPatchStatus.status).toBe(403);

    const guestPatchStatus = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: '/api/admin/orders/1/status',
      params: { id: '1' },
      body: { to: 'READY' },
    });
    expect(guestPatchStatus.status).toBe(401);

    const studentStats = await callRoute(getStatsRoute, {
      method: 'GET',
      url: '/api/admin/stats',
      cookie: student.cookie,
    });
    expect(studentStats.status).toBe(403);

    const guestStats = await callRoute(getStatsRoute, {
      method: 'GET',
      url: '/api/admin/stats',
    });
    expect(guestStats.status).toBe(401);
  });

  it('22. PENDING -> READY sets readyAt; READY -> PAID sets closedAt and removes from open list', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const created = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    const orderId = created.json.order.id;

    const readyRes = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${orderId}/status`,
      cookie: adminTok,
      params: { id: String(orderId) },
      body: { to: 'READY' },
    });
    expect(readyRes.status).toBe(200);
    expect(readyRes.json.order.status).toBe('READY');
    expect(readyRes.json.order.readyAt).not.toBeNull();
    expect(readyRes.json.order.closedAt).toBeNull();

    const paidRes = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${orderId}/status`,
      cookie: adminTok,
      params: { id: String(orderId) },
      body: { to: 'PAID' },
    });
    expect(paidRes.status).toBe(200);
    expect(paidRes.json.order.status).toBe('PAID');
    expect(paidRes.json.order.closedAt).not.toBeNull();

    const adminList = await callRoute(getAdminOrdersRoute, {
      method: 'GET',
      url: '/api/admin/orders',
      cookie: adminTok,
    });
    expect(adminList.json.orders).toHaveLength(0);
  });

  it('23. PENDING -> PAID directly returns 409 ORDER_ALREADY_UPDATED', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const created = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    const orderId = created.json.order.id;

    const paidRes = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${orderId}/status`,
      cookie: adminTok,
      params: { id: String(orderId) },
      body: { to: 'PAID' },
    });
    expect(paidRes.status).toBe(409);
    expect(paidRes.json.error.code).toBe('ORDER_ALREADY_UPDATED');
  });

  it('24. two devices calling to: READY concurrently -> one 200, one 409 ORDER_ALREADY_UPDATED', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const created = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    const orderId = created.json.order.id;

    const [r1, r2] = await Promise.all([
      callRoute(updateOrderStatusRoute, {
        method: 'PATCH',
        url: `/api/admin/orders/${orderId}/status`,
        cookie: adminTok,
        params: { id: String(orderId) },
        body: { to: 'READY' },
      }),
      callRoute(updateOrderStatusRoute, {
        method: 'PATCH',
        url: `/api/admin/orders/${orderId}/status`,
        cookie: adminTok,
        params: { id: String(orderId) },
        body: { to: 'READY' },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const failed = r1.status === 409 ? r1 : r2;
    expect(failed.json.error.code).toBe('ORDER_ALREADY_UPDATED');
  });

  it('25. cancellation restores LIMITED stock, rejects double cancel (409), supports READY->CANCELED, ignores IN_STOCK', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const hotdog = await testPrisma.products.findFirstOrThrow({ where: { name: 'נקניקייה' } });

    await testPrisma.products.update({
      where: { product_id: burger.product_id },
      data: { stock_status: 'LIMITED', stock_count: 4 },
    });
    await testPrisma.products.update({
      where: { product_id: hotdog.product_id },
      data: { stock_status: 'LIMITED', stock_count: 3 },
    });

    // Order 1: 2 burgers (stock drops 4 -> 2)
    const o1 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: burger.product_id, quantity: 2, paymentMethod: 'CASH' }] },
    });
    const o1Id = o1.json.order.id;

    // Move to READY, then CANCELED
    await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${o1Id}/status`,
      cookie: adminTok,
      params: { id: String(o1Id) },
      body: { to: 'READY' },
    });
    const cancel1 = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${o1Id}/status`,
      cookie: adminTok,
      params: { id: String(o1Id) },
      body: { to: 'CANCELED' },
    });
    expect(cancel1.status).toBe(200);
    expect(cancel1.json.order.status).toBe('CANCELED');

    const burgerAfter = await testPrisma.products.findUniqueOrThrow({
      where: { product_id: burger.product_id },
    });
    expect(burgerAfter.stock_count).toBe(4);

    // Double cancel -> 409
    const doubleCancel = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${o1Id}/status`,
      cookie: adminTok,
      params: { id: String(o1Id) },
      body: { to: 'CANCELED' },
    });
    expect(doubleCancel.status).toBe(409);
    expect(doubleCancel.json.error.code).toBe('ORDER_ALREADY_UPDATED');

    // Order 2: 1 hotdog, then hotdog switches to IN_STOCK before cancel -> stock_count stays null
    const o2 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: student.cookie,
      body: { items: [{ productId: hotdog.product_id, quantity: 1, paymentMethod: 'CASH' }] },
    });
    const o2Id = o2.json.order.id;

    await testPrisma.products.update({
      where: { product_id: hotdog.product_id },
      data: { stock_status: 'IN_STOCK', stock_count: null },
    });

    const cancel2 = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${o2Id}/status`,
      cookie: adminTok,
      params: { id: String(o2Id) },
      body: { to: 'CANCELED' },
    });
    expect(cancel2.status).toBe(200);

    const hotdogAfter = await testPrisma.products.findUniqueOrThrow({
      where: { product_id: hotdog.product_id },
    });
    expect(hotdogAfter.stock_status).toBe('IN_STOCK');
    expect(hotdogAfter.stock_count).toBeNull();
  });

  it('26. non-existent order ID returns 404 NOT_FOUND', async () => {
    const res = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: '/api/admin/orders/999999/status',
      cookie: adminTok,
      params: { id: '999999' },
      body: { to: 'READY' },
    });
    expect(res.status).toBe(404);
    expect(res.json.error.code).toBe('NOT_FOUND');
  });
});
