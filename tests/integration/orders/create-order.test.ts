import { describe, it, expect, beforeEach } from 'vitest';
import { POST as createOrderRoute } from '@/app/api/orders/route';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';
import { createStudent } from '@/tests/helpers/auth';
import { OrderCode } from '@/lib/domain/OrderCode';

describe('Run 05 — Order Creation (base cases & rejections)', () => {
  let studentTok: string;

  beforeEach(async () => {
    await resetDatabase();
    // Open kiosk for order tests unless test specifically closes it
    await testPrisma.kioskSettings.update({
      where: { id: 1 },
      data: { is_open: true, closes_at: null },
    });
    const student = await createStudent();
    studentTok = student.cookie;
  });

  it('1. closed kiosk -> 409 KIOSK_CLOSED and no order created', async () => {
    await testPrisma.kioskSettings.update({
      where: { id: 1 },
      data: { is_open: false, closes_at: null },
    });

    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const res = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }],
      },
    });

    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('KIOSK_CLOSED');
    expect(await testPrisma.orders.count()).toBe(0);
  });

  it('2. burger (CASH) + cola (CASH) -> 201, valid code, PENDING, 3200 agorot, snapshots saved', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });

    const res = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          { productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' },
          { productId: cola.product_id, quantity: 1, paymentMethod: 'CASH' },
        ],
      },
    });

    expect(res.status).toBe(201);
    const { order } = res.json;
    expect(OrderCode.isValid(order.code)).toBe(true);
    expect(order.status).toBe('PENDING');
    expect(order.totalAgorot).toBe(3200);
    expect(order.cashDueAgorot).toBe(3200);
    expect(order.voucherCount).toBe(0);
    expect(order.items).toHaveLength(2);
    expect(order.items[0].productName).toBe('המבורגר');
    expect(order.items[0].unitPriceAgorot).toBe(2500);
    expect(order.items[1].productName).toBe('קולה');
    expect(order.items[1].unitPriceAgorot).toBe(700);
  });

  it('3. 2 burgers (VOUCHER) with fried onion -> voucherCount=2, cashDue=400, total=5400', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const friedOnion = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'בצל מטוגן' } });

    const res = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burger.product_id,
            quantity: 2,
            paymentMethod: 'VOUCHER',
            toppingIds: [friedOnion.topping_id],
          },
        ],
      },
    });

    expect(res.status).toBe(201);
    const { order } = res.json;
    expect(order.voucherCount).toBe(2);
    expect(order.cashDueAgorot).toBe(400);
    expect(order.totalAgorot).toBe(5400);
    expect(order.items[0].toppings).toHaveLength(1);
    expect(order.items[0].toppings[0].name).toBe('בצל מטוגן');
    expect(order.items[0].toppings[0].extraPriceAgorot).toBe(200);
  });

  it('4. fries (VOUCHER) -> 400 VOUCHER_NOT_ALLOWED with lineIndexes [0]', async () => {
    const fries = await testPrisma.products.findFirstOrThrow({ where: { name: "צ'יפס" } });

    const res = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [{ productId: fries.product_id, quantity: 1, paymentMethod: 'VOUCHER' }],
      },
    });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe('VOUCHER_NOT_ALLOWED');
    expect(res.json.error.details.lineIndexes).toEqual([0]);
  });

  it('5. burger combo with toppings on fixed components + sprite -> top-level + 3 child lines, 3700 agorot', async () => {
    const burgerCombo = await testPrisma.products.findFirstOrThrow({
      where: { name: 'עסקית המבורגר' },
      include: { combo_components: { orderBy: { sort_order: 'asc' } } },
    });
    const friedOnion = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'בצל מטוגן' } });
    const ketchup = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'קטשופ' } });
    const sprite = await testPrisma.products.findFirstOrThrow({ where: { name: 'ספרייט' } });

    const [mainComp, sideComp, drinkComp] = burgerCombo.combo_components;

    const res = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              {
                componentId: mainComp.component_id,
                toppingIds: [friedOnion.topping_id, ketchup.topping_id],
              },
              {
                componentId: sideComp.component_id,
                toppingIds: [ketchup.topping_id],
              },
              {
                componentId: drinkComp.component_id,
                productId: sprite.product_id,
              },
            ],
          },
        ],
      },
    });

    expect(res.status).toBe(201);
    const { order } = res.json;
    expect(order.totalAgorot).toBe(3700);
    expect(order.cashDueAgorot).toBe(3700);
    expect(order.items).toHaveLength(1);

    const parent = order.items[0];
    expect(parent.unitPriceAgorot).toBe(3500);
    expect(parent.lineTotalAgorot).toBe(3700);
    expect(parent.paymentMethod).toBe('CASH');
    expect(parent.components).toHaveLength(3);

    for (const child of parent.components) {
      expect(child.unitPriceAgorot).toBe(0);
      expect(child.lineTotalAgorot).toBe(0);
      expect(child.paymentMethod).toBeNull();
    }

    expect(parent.components[0].productName).toBe('המבורגר');
    expect(parent.components[0].toppings.map((t: any) => t.name).sort()).toEqual(
      ['בצל מטוגן', 'קטשופ'].sort(),
    );
    expect(parent.components[1].productName).toBe("צ'יפס");
    expect(parent.components[1].toppings.map((t: any) => t.name)).toEqual(['קטשופ']);
    expect(parent.components[2].productName).toBe('ספרייט');
    expect(parent.components[2].toppings).toEqual([]);
  });

  it('6. combo rejections: VOUCHER -> 400 VOUCHER_NOT_ALLOWED; missing/duplicate/foreign component -> 400 INVALID_ORDER', async () => {
    const burgerCombo = await testPrisma.products.findFirstOrThrow({
      where: { name: 'עסקית המבורגר' },
      include: { combo_components: { orderBy: { sort_order: 'asc' } } },
    });
    const sprite = await testPrisma.products.findFirstOrThrow({ where: { name: 'ספרייט' } });
    const [mainComp, sideComp, drinkComp] = burgerCombo.combo_components;

    const voucherRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'VOUCHER',
            components: [
              { componentId: mainComp.component_id },
              { componentId: sideComp.component_id },
              { componentId: drinkComp.component_id, productId: sprite.product_id },
            ],
          },
        ],
      },
    });
    expect(voucherRes.status).toBe(400);
    expect(voucherRes.json.error.code).toBe('VOUCHER_NOT_ALLOWED');

    // Missing drink component
    const missingRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id },
              { componentId: sideComp.component_id },
            ],
          },
        ],
      },
    });
    expect(missingRes.status).toBe(400);
    expect(missingRes.json.error.code).toBe('INVALID_ORDER');

    // Duplicate component
    const dupRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id },
              { componentId: mainComp.component_id },
              { componentId: drinkComp.component_id, productId: sprite.product_id },
            ],
          },
        ],
      },
    });
    expect(dupRes.status).toBe(400);
    expect(dupRes.json.error.code).toBe('INVALID_ORDER');

    // Foreign componentId
    const foreignRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id },
              { componentId: sideComp.component_id },
              { componentId: 999999, productId: sprite.product_id },
            ],
          },
        ],
      },
    });
    expect(foreignRes.status).toBe(400);
    expect(foreignRes.json.error.code).toBe('INVALID_ORDER');
  });

  it('7. combo component rejections: wrong choice category, toppings on choice, wrong fixed productId -> 400 INVALID_ORDER', async () => {
    const burgerCombo = await testPrisma.products.findFirstOrThrow({
      where: { name: 'עסקית המבורגר' },
      include: { combo_components: { orderBy: { sort_order: 'asc' } } },
    });
    const fries = await testPrisma.products.findFirstOrThrow({ where: { name: "צ'יפס" } });
    const sprite = await testPrisma.products.findFirstOrThrow({ where: { name: 'ספרייט' } });
    const ketchup = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'קטשופ' } });
    const [mainComp, sideComp, drinkComp] = burgerCombo.combo_components;

    // Choice with fries (wrong category)
    const wrongChoiceRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id },
              { componentId: sideComp.component_id },
              { componentId: drinkComp.component_id, productId: fries.product_id },
            ],
          },
        ],
      },
    });
    expect(wrongChoiceRes.status).toBe(400);
    expect(wrongChoiceRes.json.error.code).toBe('INVALID_ORDER');

    // Toppings on choice component
    const choiceToppingsRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id },
              { componentId: sideComp.component_id },
              {
                componentId: drinkComp.component_id,
                productId: sprite.product_id,
                toppingIds: [ketchup.topping_id],
              },
            ],
          },
        ],
      },
    });
    expect(choiceToppingsRes.status).toBe(400);
    expect(choiceToppingsRes.json.error.code).toBe('INVALID_ORDER');

    // Different productId on fixed component
    const wrongFixedRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id, productId: fries.product_id },
              { componentId: sideComp.component_id },
              { componentId: drinkComp.component_id, productId: sprite.product_id },
            ],
          },
        ],
      },
    });
    expect(wrongFixedRes.status).toBe(400);
    expect(wrongFixedRes.json.error.code).toBe('INVALID_ORDER');
  });

  it('8. unassociated sauce on cola -> 400 INVALID_ORDER; unavailable topping "חסה" -> 409 ITEM_UNAVAILABLE', async () => {
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const ketchup = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'קטשופ' } });
    const lettuce = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'חסה' } });

    const res1 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: cola.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            toppingIds: [ketchup.topping_id],
          },
        ],
      },
    });
    expect(res1.status).toBe(400);
    expect(res1.json.error.code).toBe('INVALID_ORDER');

    await testPrisma.toppings.update({
      where: { topping_id: lettuce.topping_id },
      data: { is_available: false },
    });

    const res2 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          {
            productId: burger.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            toppingIds: [lettuce.topping_id],
          },
        ],
      },
    });
    expect(res2.status).toBe(409);
    expect(res2.json.error.code).toBe('ITEM_UNAVAILABLE');
    expect(res2.json.error.message).toContain('חסה');
    expect(res2.json.error.details.productIds).toEqual([]);
    expect(res2.json.error.details.lineIndexes).toEqual([0]);
  });

  it('9. cola OUT_OF_STOCK across lines [0, 2] -> 409 with productIds & lineIndexes; archived -> 409; missing -> 400', async () => {
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const hotdog = await testPrisma.products.findFirstOrThrow({ where: { name: 'נקניקייה' } });
    const burgerCombo = await testPrisma.products.findFirstOrThrow({
      where: { name: 'עסקית המבורגר' },
      include: { combo_components: { orderBy: { sort_order: 'asc' } } },
    });
    const [mainComp, sideComp, drinkComp] = burgerCombo.combo_components;

    await testPrisma.products.update({
      where: { product_id: cola.product_id },
      data: { stock_status: 'OUT_OF_STOCK' },
    });

    const res1 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          { productId: cola.product_id, quantity: 1, paymentMethod: 'CASH' },
          { productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' },
          {
            productId: burgerCombo.product_id,
            quantity: 1,
            paymentMethod: 'CASH',
            components: [
              { componentId: mainComp.component_id },
              { componentId: sideComp.component_id },
              { componentId: drinkComp.component_id, productId: cola.product_id },
            ],
          },
        ],
      },
    });
    expect(res1.status).toBe(409);
    expect(res1.json.error.code).toBe('ITEM_UNAVAILABLE');
    expect(res1.json.error.details.productIds).toEqual([cola.product_id]);
    expect(res1.json.error.details.lineIndexes).toEqual([0, 2]);

    // Archived product -> 409
    await testPrisma.products.update({
      where: { product_id: hotdog.product_id },
      data: { is_archived: true },
    });
    const res2 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [{ productId: hotdog.product_id, quantity: 1, paymentMethod: 'CASH' }],
      },
    });
    expect(res2.status).toBe(409);
    expect(res2.json.error.code).toBe('ITEM_UNAVAILABLE');

    // Non-existent product -> 400 INVALID_ORDER
    const res3 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [{ productId: 999999, quantity: 1, paymentMethod: 'CASH' }],
      },
    });
    expect(res3.status).toBe(400);
    expect(res3.json.error.code).toBe('INVALID_ORDER');
  });

  it('10. 11 total units -> 400 ORDER_TOO_LARGE; quantity 6 on line -> 400 VALIDATION_ERROR', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });
    const fries = await testPrisma.products.findFirstOrThrow({ where: { name: "צ'יפס" } });

    const res1 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [
          { productId: burger.product_id, quantity: 5, paymentMethod: 'CASH' },
          { productId: cola.product_id, quantity: 5, paymentMethod: 'CASH' },
          { productId: fries.product_id, quantity: 1, paymentMethod: 'CASH' },
        ],
      },
    });
    expect(res1.status).toBe(400);
    expect(res1.json.error.code).toBe('ORDER_TOO_LARGE');

    const res2 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [{ productId: burger.product_id, quantity: 6, paymentMethod: 'CASH' }],
      },
    });
    expect(res2.status).toBe(400);
    expect(res2.json.error.code).toBe('VALIDATION_ERROR');
  });

  it('11. forged price fields rejected with 400 VALIDATION_ERROR; valid order uses server price', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    const res1 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH', price: 1 }],
      },
    });
    expect(res1.status).toBe(400);
    expect(res1.json.error.code).toBe('VALIDATION_ERROR');

    const res2 = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        totalAgorot: 1,
        items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }],
      },
    });
    expect(res2.status).toBe(400);
    expect(res2.json.error.code).toBe('VALIDATION_ERROR');
    expect(await testPrisma.orders.count()).toBe(0);

    const validRes = await callRoute(createOrderRoute, {
      method: 'POST',
      url: '/api/orders',
      cookie: studentTok,
      body: {
        items: [{ productId: burger.product_id, quantity: 1, paymentMethod: 'CASH' }],
      },
    });
    expect(validRes.status).toBe(201);
    expect(validRes.json.order.totalAgorot).toBe(2500);
  });
});
