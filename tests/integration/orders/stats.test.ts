import { describe, it, expect, beforeEach } from 'vitest';
import { GET as getStatsRoute } from '@/app/api/admin/stats/route';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';
import { adminCookie, createStudent } from '@/tests/helpers/auth';
import { StatsService } from '@/lib/services/StatsService';
import { IsraelTime } from '@/lib/domain/IsraelTime';

describe('Run 05 — Admin stats', () => {
  let adminTok: string;

  beforeEach(async () => {
    await resetDatabase();
    adminTok = await adminCookie();
  });

  it('27 & 28. calculates daily (14d, PAID only), today row, and topProducts (7d, combos as 1 line, max 5)', async () => {
    const student = await createStudent();
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const hotdog = await testPrisma.products.findFirstOrThrow({ where: { name: 'נקניקייה' } });
    const fries = await testPrisma.products.findFirstOrThrow({ where: { name: "צ'יפס" } });
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });
    const sprite = await testPrisma.products.findFirstOrThrow({ where: { name: 'ספרייט' } });
    const zero = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה זירו' } });
    const burgerCombo = await testPrisma.products.findFirstOrThrow({ where: { name: 'עסקית המבורגר' } });

    const now = new Date('2026-10-21T10:00:00.000Z'); // 13:00 Asia/Jerusalem
    const dayMs = 24 * 60 * 60 * 1000;
    const todayStart = now;
    const yesterday = new Date(now.getTime() - 1 * dayMs);
    const days10Ago = new Date(now.getTime() - 10 * dayMs);
    const days20Ago = new Date(now.getTime() - 20 * dayMs);

    // 1. Today PAID order (10 min prep): 2 burgers (voucher) + 3 burger combos (cash)
    const oToday = await testPrisma.orders.create({
      data: {
        order_code: 'aaaa',
        user_id: student.id,
        status: 'PAID',
        total_agorot: 15500,
        cash_due_agorot: 10500,
        voucher_count: 2,
        created_at: todayStart,
        ready_at: new Date(todayStart.getTime() + 10 * 60 * 1000),
        closed_at: new Date(todayStart.getTime() + 12 * 60 * 1000),
      },
    });
    await testPrisma.orderItems.create({
      data: {
        order_id: oToday.order_id,
        product_id: burger.product_id,
        product_name: burger.name,
        unit_price_agorot: 2500,
        quantity: 2,
        payment_method: 'VOUCHER',
        line_total_agorot: 5000,
      },
    });
    const comboParent = await testPrisma.orderItems.create({
      data: {
        order_id: oToday.order_id,
        product_id: burgerCombo.product_id,
        product_name: burgerCombo.name,
        unit_price_agorot: 3500,
        quantity: 3,
        payment_method: 'CASH',
        line_total_agorot: 10500,
      },
    });
    // Child lines of the combo (same product_name as burger/fries/sprite) must NOT be counted in topProducts
    await testPrisma.orderItems.createMany({
      data: [
        {
          order_id: oToday.order_id,
          parent_item_id: comboParent.order_item_id,
          product_id: burger.product_id,
          product_name: burger.name,
          unit_price_agorot: 0,
          quantity: 3,
          payment_method: null,
          line_total_agorot: 0,
        },
        {
          order_id: oToday.order_id,
          parent_item_id: comboParent.order_item_id,
          product_id: fries.product_id,
          product_name: fries.name,
          unit_price_agorot: 0,
          quantity: 3,
          payment_method: null,
          line_total_agorot: 0,
        },
        {
          order_id: oToday.order_id,
          parent_item_id: comboParent.order_item_id,
          product_id: sprite.product_id,
          product_name: sprite.name,
          unit_price_agorot: 0,
          quantity: 3,
          payment_method: null,
          line_total_agorot: 0,
        },
      ],
    });

    // 2. Yesterday PAID order (4 min prep): 5 colas, 4 hotdogs, 3 fries, 2 sprites, 1 zero (6 distinct products)
    const oYesterday = await testPrisma.orders.create({
      data: {
        order_code: 'bbbb',
        user_id: student.id,
        status: 'PAID',
        total_agorot: 16800,
        cash_due_agorot: 16800,
        voucher_count: 0,
        created_at: yesterday,
        ready_at: new Date(yesterday.getTime() + 4 * 60 * 1000),
        closed_at: new Date(yesterday.getTime() + 5 * 60 * 1000),
      },
    });
    await testPrisma.orderItems.createMany({
      data: [
        {
          order_id: oYesterday.order_id,
          product_id: cola.product_id,
          product_name: cola.name,
          unit_price_agorot: 700,
          quantity: 5,
          payment_method: 'CASH',
          line_total_agorot: 3500,
        },
        {
          order_id: oYesterday.order_id,
          product_id: hotdog.product_id,
          product_name: hotdog.name,
          unit_price_agorot: 1800,
          quantity: 4,
          payment_method: 'CASH',
          line_total_agorot: 7200,
        },
        {
          order_id: oYesterday.order_id,
          product_id: fries.product_id,
          product_name: fries.name,
          unit_price_agorot: 1000,
          quantity: 3,
          payment_method: 'CASH',
          line_total_agorot: 3000,
        },
        {
          order_id: oYesterday.order_id,
          product_id: sprite.product_id,
          product_name: sprite.name,
          unit_price_agorot: 700,
          quantity: 2,
          payment_method: 'CASH',
          line_total_agorot: 1400,
        },
        {
          order_id: oYesterday.order_id,
          product_id: zero.product_id,
          product_name: zero.name,
          unit_price_agorot: 700,
          quantity: 1,
          payment_method: 'CASH',
          line_total_agorot: 700,
        },
      ],
    });

    // 3. 10 days ago PAID order (6 min prep) — in 14d daily, NOT in 7d topProducts
    const o10 = await testPrisma.orders.create({
      data: {
        order_code: 'cccc',
        user_id: student.id,
        status: 'PAID',
        total_agorot: 7000,
        cash_due_agorot: 7000,
        voucher_count: 0,
        created_at: days10Ago,
        ready_at: new Date(days10Ago.getTime() + 6 * 60 * 1000),
        closed_at: new Date(days10Ago.getTime() + 7 * 60 * 1000),
      },
    });
    await testPrisma.orderItems.create({
      data: {
        order_id: o10.order_id,
        product_id: zero.product_id,
        product_name: zero.name,
        unit_price_agorot: 700,
        quantity: 10,
        payment_method: 'CASH',
        line_total_agorot: 7000,
      },
    });

    // 4. 20 days ago PAID order — outside 14d window
    await testPrisma.orders.create({
      data: {
        order_code: 'dddd',
        user_id: student.id,
        status: 'PAID',
        total_agorot: 5000,
        cash_due_agorot: 5000,
        voucher_count: 0,
        created_at: days20Ago,
        ready_at: new Date(days20Ago.getTime() + 3 * 60 * 1000),
        closed_at: new Date(days20Ago.getTime() + 4 * 60 * 1000),
      },
    });

    // 5. Today CANCELED order — must be ignored everywhere
    await testPrisma.orders.create({
      data: {
        order_code: 'eeee',
        user_id: student.id,
        status: 'CANCELED',
        total_agorot: 9900,
        cash_due_agorot: 9900,
        voucher_count: 0,
        created_at: todayStart,
        closed_at: todayStart,
      },
    });

    const statsService = new StatsService(testPrisma);
    const stats = await statsService.getStats(now);

    expect(stats.daily).toHaveLength(3);
    expect(stats.today).toEqual({
      date: IsraelTime.dateKey(todayStart),
      orders: 1,
      vouchers: 2,
      cashAgorot: 10500,
      avgPrepMinutes: 10,
    });
    expect(stats.daily[0]).toEqual(stats.today);
    expect(stats.daily[1]).toEqual({
      date: IsraelTime.dateKey(yesterday),
      orders: 1,
      vouchers: 0,
      cashAgorot: 16800,
      avgPrepMinutes: 4,
    });
    expect(stats.daily[2]).toEqual({
      date: IsraelTime.dateKey(days10Ago),
      orders: 1,
      vouchers: 0,
      cashAgorot: 7000,
      avgPrepMinutes: 6,
    });

    // Top 5 in last 7 days: cola(5), hotdog(4), burgerCombo(3), fries(3), burger(2)
    expect(stats.topProducts).toHaveLength(5);
    expect(stats.topProducts).toEqual([
      { productName: 'קולה', units: 5, revenueAgorot: 3500 },
      { productName: 'נקניקייה', units: 4, revenueAgorot: 7200 },
      { productName: 'עסקית המבורגר', units: 3, revenueAgorot: 10500 },
      { productName: "צ'יפס", units: 3, revenueAgorot: 3000 },
      { productName: 'המבורגר', units: 2, revenueAgorot: 5000 },
    ]);

    // Verify all numeric fields are plain JS numbers (not BigInt or string)
    expect(typeof stats.today.orders).toBe('number');
    expect(typeof stats.today.cashAgorot).toBe('number');
    expect(typeof stats.today.avgPrepMinutes).toBe('number');
    expect(typeof stats.topProducts[0].units).toBe('number');
    expect(typeof stats.topProducts[0].revenueAgorot).toBe('number');
  });

  it('29. GET /api/admin/stats with no orders returns zeroed today, empty daily & topProducts', async () => {
    const res = await callRoute(getStatsRoute, {
      method: 'GET',
      url: '/api/admin/stats',
      cookie: adminTok,
    });

    expect(res.status).toBe(200);
    expect(res.json.today).toEqual({
      date: IsraelTime.dateKey(new Date()),
      orders: 0,
      vouchers: 0,
      cashAgorot: 0,
      avgPrepMinutes: null,
    });
    expect(res.json.daily).toEqual([]);
    expect(res.json.topProducts).toEqual([]);
  });
});
