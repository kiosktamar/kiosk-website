import { beforeAll, describe, expect, it } from 'vitest';
import type {
  AdminOrdersResponse,
  CreateOrderResponse,
  MenuResponse,
  MyOrdersResponse,
  StatsResponse,
} from '@/lib/contracts/api';
import { Money } from '@/lib/domain/Money';
import { adminCookie } from '@/tests/helpers/auth';
import { resetDatabase } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';

import { PATCH as updateKioskRoute } from '@/app/api/admin/kiosk/route';
import { GET as adminOrdersRoute } from '@/app/api/admin/orders/route';
import { PATCH as updateOrderStatusRoute } from '@/app/api/admin/orders/[id]/status/route';
import { GET as adminStatsRoute } from '@/app/api/admin/stats/route';
import { POST as resetPasswordRoute } from '@/app/api/admin/users/[id]/reset-password/route';
import { POST as checkPhoneRoute } from '@/app/api/auth/check-phone/route';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { GET as meRoute } from '@/app/api/auth/me/route';
import { POST as registerRoute } from '@/app/api/auth/register/route';
import { GET as menuRoute } from '@/app/api/menu/route';
import { GET as myOrdersRoute } from '@/app/api/orders/mine/route';
import { POST as createOrderRoute } from '@/app/api/orders/route';

describe('Full end-to-end API workday flow', () => {
  beforeAll(async () => {
    await resetDatabase();
  });

  it('runs a complete workday from kiosk open to order completion, stats, and password reset', async () => {
    // 1. Admin logs in and opens kiosk with closing time 2 hours from now
    const adminToken = await adminCookie();
    const closesAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const openRes = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminToken,
      body: { isOpen: true, closesAt },
    });
    expect(openRes.status).toBe(200);
    expect(openRes.json.open).toBe(true);

    // 2. New student: check-phone -> register -> GET /api/menu
    const studentPhone = '0548881234';
    const checkRes = await callRoute(checkPhoneRoute, {
      method: 'POST',
      url: '/api/auth/check-phone',
      body: { phone: studentPhone },
    });
    expect(checkRes.status).toBe(200);
    expect(checkRes.json.exists).toBe(false);

    const registerRes = await callRoute(registerRoute, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        phone: studentPhone,
        fullName: 'דוד כהן',
        password: 'student-pass-123',
        passwordConfirm: 'student-pass-123',
      },
    });
    expect(registerRes.status).toBe(201);
    const studentId = registerRes.json.user.id as number;
    let studentToken = registerRes.setCookie!;
    expect(studentToken).toBeTruthy();

    const menuRes = await callRoute(menuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentToken,
    });
    expect(menuRes.status).toBe(200);
    const menu = menuRes.json as MenuResponse;
    const allProducts = menu.categories.flatMap((c) => c.products);

    const hamburger = allProducts.find((p) => p.name === 'המבורגר');
    expect(hamburger).toBeDefined();
    const friedOnion = hamburger!.toppings.find((t) => t.name === 'בצל מטוגן');
    expect(friedOnion).toBeDefined();

    const hotdogCombo = allProducts.find((p) => p.name === 'עסקית נקניקייה');
    expect(hotdogCombo).toBeDefined();
    expect(hotdogCombo!.comboComponents).not.toBeNull();

    const comboComponentsPayload = hotdogCombo!.comboComponents!.map((comp) => {
      if (comp.kind === 'FIXED') {
        return { componentId: comp.id, toppingIds: [] };
      }
      const sprite = comp.options.find((opt) => opt.name === 'ספרייט');
      expect(sprite).toBeDefined();
      return { componentId: comp.id, productId: sprite!.id };
    });

    // 3. Student orders: hamburger with voucher + fried onion (200 agorot), and hotdog combo with Sprite (2800 agorot)
    const createOrderRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentToken,
      body: {
        items: [
          {
            productId: hamburger!.id,
            quantity: 1,
            paymentMethod: 'VOUCHER',
            toppingIds: [friedOnion!.id],
          },
          {
            productId: hotdogCombo!.id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: comboComponentsPayload,
          },
        ],
      },
    });
    expect(createOrderRes.status).toBe(201);
    const createdOrder = (createOrderRes.json as CreateOrderResponse).order;
    expect(createdOrder.cashDueAgorot).toBe(3000);
    expect(createdOrder.voucherCount).toBe(1);

    // 4. Admin sees the order in GET /api/admin/orders with correct amount to collect
    const adminOrdersRes1 = await callRoute(adminOrdersRoute, {
      method: 'GET',
      url: '/api/admin/orders',
      cookie: adminToken,
    });
    expect(adminOrdersRes1.status).toBe(200);
    const adminOrders1 = (adminOrdersRes1.json as AdminOrdersResponse).orders;
    const foundOrder = adminOrders1.find((o) => o.id === createdOrder.id);
    expect(foundOrder).toBeDefined();
    expect(foundOrder!.cashDueAgorot).toBe(3000);
    expect(foundOrder!.voucherCount).toBe(1);
    expect(
      Money.paymentSummary(foundOrder!.voucherCount, foundOrder!.cashDueAgorot, {
        cashSuffix: false,
      }),
    ).toBe('1 שובר + ₪30');

    // 5. Admin marks READY; student sees READY in /api/orders/mine
    const markReadyRes = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${createdOrder.id}/status`,
      params: { id: String(createdOrder.id) },
      cookie: adminToken,
      body: { to: 'READY' },
    });
    expect(markReadyRes.status).toBe(200);
    expect(markReadyRes.json.order.status).toBe('READY');

    const myOrdersReadyRes = await callRoute(myOrdersRoute, {
      method: 'GET',
      url: '/api/orders/mine',
      cookie: studentToken,
    });
    expect(myOrdersReadyRes.status).toBe(200);
    const myOrdersReady = myOrdersReadyRes.json as MyOrdersResponse;
    expect(myOrdersReady.open.some((o) => o.id === createdOrder.id && o.status === 'READY')).toBe(
      true,
    );

    // 6. Admin marks PAID; order moves to recentClosed for student and disappears from admin list
    const markPaidRes = await callRoute(updateOrderStatusRoute, {
      method: 'PATCH',
      url: `/api/admin/orders/${createdOrder.id}/status`,
      params: { id: String(createdOrder.id) },
      cookie: adminToken,
      body: { to: 'PAID' },
    });
    expect(markPaidRes.status).toBe(200);
    expect(markPaidRes.json.order.status).toBe('PAID');

    const myOrdersPaidRes = await callRoute(myOrdersRoute, {
      method: 'GET',
      url: '/api/orders/mine',
      cookie: studentToken,
    });
    expect(myOrdersPaidRes.status).toBe(200);
    const myOrdersPaid = myOrdersPaidRes.json as MyOrdersResponse;
    expect(myOrdersPaid.open.some((o) => o.id === createdOrder.id)).toBe(false);
    expect(
      myOrdersPaid.recentClosed.some((o) => o.id === createdOrder.id && o.status === 'PAID'),
    ).toBe(true);

    const adminOrdersRes2 = await callRoute(adminOrdersRoute, {
      method: 'GET',
      url: '/api/admin/orders',
      cookie: adminToken,
    });
    expect(adminOrdersRes2.status).toBe(200);
    expect(
      (adminOrdersRes2.json as AdminOrdersResponse).orders.some((o) => o.id === createdOrder.id),
    ).toBe(false);

    // 7. GET /api/admin/stats shows 1 order today with correct cash and vouchers
    const statsRes = await callRoute(adminStatsRoute, {
      method: 'GET',
      url: '/api/admin/stats',
      cookie: adminToken,
    });
    expect(statsRes.status).toBe(200);
    const stats = statsRes.json as StatsResponse;
    expect(stats.today.orders).toBe(1);
    expect(stats.today.cashAgorot).toBe(3000);
    expect(stats.today.vouchers).toBe(1);

    // 8. Admin resets student password; old cookie gets 401; login with 123456 returns isDefaultPassword = true
    const resetRes = await callRoute(resetPasswordRoute, {
      method: 'POST',
      url: `/api/admin/users/${studentId}/reset-password`,
      params: { id: String(studentId) },
      cookie: adminToken,
    });
    expect(resetRes.status).toBe(200);

    const staleMeRes = await callRoute(meRoute, {
      method: 'GET',
      url: '/api/auth/me',
      cookie: studentToken,
    });
    expect(staleMeRes.status).toBe(401);

    const reloginRes = await callRoute(loginRoute, {
      method: 'POST',
      url: '/api/auth/login',
      body: { phone: studentPhone, password: '123456' },
    });
    expect(reloginRes.status).toBe(200);
    expect(reloginRes.json.isDefaultPassword).toBe(true);
    studentToken = reloginRes.setCookie!;
    expect(studentToken).toBeTruthy();
  });
});
