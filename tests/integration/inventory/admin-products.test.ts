import { describe, it, expect, beforeEach } from 'vitest';
import {
  GET as getAdminProductsRoute,
  POST as createProductRoute,
} from '@/app/api/admin/products/route';
import { PATCH as updateProductRoute } from '@/app/api/admin/products/[id]/route';
import { PUT as setProductToppingsRoute } from '@/app/api/admin/products/[id]/toppings/route';
import { PUT as setComboComponentsRoute } from '@/app/api/admin/products/[id]/combo/route';
import { POST as createToppingRoute } from '@/app/api/admin/toppings/route';
import { PATCH as updateToppingRoute } from '@/app/api/admin/toppings/[id]/route';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';
import { adminCookie, createStudent } from '@/tests/helpers/auth';

describe('Run 04 — Admin products, toppings, combos & stock management', () => {
  let adminTok: string;
  let studentTok: string;

  beforeEach(async () => {
    await resetDatabase();
    adminTok = await adminCookie();
    const student = await createStudent();
    studentTok = student.cookie;
  });

  it('creates product: 201, IN_STOCK, sortOrder is max+1; duplicate name yields 409 DUPLICATE_NAME', async () => {
    const mainCat = await testPrisma.categories.findUniqueOrThrow({ where: { name: 'מנות עיקריות' } });
    const existingMax = await testPrisma.products.aggregate({
      where: { category_id: mainCat.category_id },
      _max: { sort_order: true },
    });
    const expectedSortOrder = (existingMax._max.sort_order ?? 0) + 1;

    const res = await callRoute(createProductRoute, {
      method: 'POST',
      url: '/api/admin/products',
      cookie: adminTok,
      body: {
        categoryId: mainCat.category_id,
        name: 'שניצל בלחמנייה',
        priceAgorot: 3500,
        description: 'שניצל פריך',
      },
    });

    expect(res.status).toBe(201);
    expect(res.json.product.name).toBe('שניצל בלחמנייה');
    expect(res.json.product.stockStatus).toBe('IN_STOCK');
    expect(res.json.product.stockCount).toBeNull();
    expect(res.json.product.sortOrder).toBe(expectedSortOrder);

    // Duplicate name in the same category
    const dupRes = await callRoute(createProductRoute, {
      method: 'POST',
      url: '/api/admin/products',
      cookie: adminTok,
      body: {
        categoryId: mainCat.category_id,
        name: ' שניצל בלחמנייה ',
        priceAgorot: 3800,
      },
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.json.error.code).toBe('DUPLICATE_NAME');

    // Duplicate name even when product was archived in the same category
    await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${res.json.product.id}`,
      cookie: adminTok,
      params: { id: String(res.json.product.id) },
      body: { isArchived: true },
    });
    const dupArchivedRes = await callRoute(createProductRoute, {
      method: 'POST',
      url: '/api/admin/products',
      cookie: adminTok,
      body: {
        categoryId: mainCat.category_id,
        name: 'שניצל בלחמנייה',
        priceAgorot: 3800,
      },
    });
    expect(dupArchivedRes.status).toBe(409);
    expect(dupArchivedRes.json.error.code).toBe('DUPLICATE_NAME');
  });

  it('stock transitions: transition to LIMITED with count, update count only, reject count on IN_STOCK', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });

    // Transition to LIMITED with stockCount: 37
    const res1 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${burger.product_id}`,
      cookie: adminTok,
      params: { id: String(burger.product_id) },
      body: { stockStatus: 'LIMITED', stockCount: 37 },
    });
    expect(res1.status).toBe(200);
    expect(res1.json.product.stockStatus).toBe('LIMITED');
    expect(res1.json.product.stockCount).toBe(37);

    // Update stockCount alone when already LIMITED
    const res2 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${burger.product_id}`,
      cookie: adminTok,
      params: { id: String(burger.product_id) },
      body: { stockCount: 36 },
    });
    expect(res2.status).toBe(200);
    expect(res2.json.product.stockCount).toBe(36);

    // Switch back to IN_STOCK: stockCount returns null
    const res3 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${burger.product_id}`,
      cookie: adminTok,
      params: { id: String(burger.product_id) },
      body: { stockStatus: 'IN_STOCK' },
    });
    expect(res3.status).toBe(200);
    expect(res3.json.product.stockStatus).toBe('IN_STOCK');
    expect(res3.json.product.stockCount).toBeNull();

    // Sending stockCount alone on IN_STOCK product must fail
    const res4 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${burger.product_id}`,
      cookie: adminTok,
      params: { id: String(burger.product_id) },
      body: { stockCount: 10 },
    });
    expect(res4.status).toBe(400);
    expect(res4.json.error.code).toBe('INVALID_STOCK_UPDATE');

    // Sending stockCount with OUT_OF_STOCK must fail
    const res5 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${burger.product_id}`,
      cookie: adminTok,
      params: { id: String(burger.product_id) },
      body: { stockStatus: 'OUT_OF_STOCK', stockCount: 5 },
    });
    expect(res5.status).toBe(400);
    expect(res5.json.error.code).toBe('INVALID_STOCK_UPDATE');
  });

  it('rejects LIMITED without stockCount, combo as LIMITED, and acceptsVoucher on combo', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const combo = await testPrisma.products.findFirstOrThrow({ where: { name: 'עסקית המבורגר' } });

    // LIMITED without stockCount on single product
    const res1 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${burger.product_id}`,
      cookie: adminTok,
      params: { id: String(burger.product_id) },
      body: { stockStatus: 'LIMITED' },
    });
    expect(res1.status).toBe(400);
    expect(res1.json.error.code).toBe('INVALID_STOCK_UPDATE');

    // Combo cannot be LIMITED
    const res2 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${combo.product_id}`,
      cookie: adminTok,
      params: { id: String(combo.product_id) },
      body: { stockStatus: 'LIMITED', stockCount: 10 },
    });
    expect(res2.status).toBe(400);
    expect(res2.json.error.code).toBe('INVALID_STOCK_UPDATE');

    // Combo cannot accept voucher
    const res3 = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${combo.product_id}`,
      cookie: adminTok,
      params: { id: String(combo.product_id) },
      body: { acceptsVoucher: true },
    });
    expect(res3.status).toBe(400);
    expect(res3.json.error.code).toBe('VOUCHER_NOT_ALLOWED');
  });

  it('setProductToppings: validates category allowances and replaces toppings', async () => {
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });
    const fries = await testPrisma.products.findFirstOrThrow({ where: { name: 'צ\'יפס' } });
    const lettuce = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'חסה' } }); // TOPPING
    const ketchup = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'קטשופ' } }); // SAUCE
    const mayo = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'מיונז' } }); // SAUCE

    // Assign sauce to drink (drink category allows neither) -> 400 INVALID_TOPPING_ASSIGNMENT
    const res1 = await callRoute(setProductToppingsRoute, {
      method: 'PUT',
      url: `/api/admin/products/${cola.product_id}/toppings`,
      cookie: adminTok,
      params: { id: String(cola.product_id) },
      body: { toppingIds: [ketchup.topping_id] },
    });
    expect(res1.status).toBe(400);
    expect(res1.json.error.code).toBe('INVALID_TOPPING_ASSIGNMENT');

    // Assign topping (lettuce) to fries (fries category allows only sauces) -> 400 INVALID_TOPPING_ASSIGNMENT
    const res2 = await callRoute(setProductToppingsRoute, {
      method: 'PUT',
      url: `/api/admin/products/${fries.product_id}/toppings`,
      cookie: adminTok,
      params: { id: String(fries.product_id) },
      body: { toppingIds: [lettuce.topping_id] },
    });
    expect(res2.status).toBe(400);
    expect(res2.json.error.code).toBe('INVALID_TOPPING_ASSIGNMENT');

    // Assign sauce to fries -> succeeds and replaces list
    const res3 = await callRoute(setProductToppingsRoute, {
      method: 'PUT',
      url: `/api/admin/products/${fries.product_id}/toppings`,
      cookie: adminTok,
      params: { id: String(fries.product_id) },
      body: { toppingIds: [ketchup.topping_id, mayo.topping_id] },
    });
    expect(res3.status).toBe(200);
    expect(res3.json.product.toppingIds).toEqual([ketchup.topping_id, mayo.topping_id]);
  });

  it('setComboComponents: sets ordered components and rejects invalid configs', async () => {
    const combo = await testPrisma.products.findFirstOrThrow({ where: { name: 'עסקית המבורגר' } });
    const singleBurger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const drinksCat = await testPrisma.categories.findUniqueOrThrow({ where: { name: 'שתייה' } });
    const hotdogCombo = await testPrisma.products.findFirstOrThrow({ where: { name: 'עסקית נקניקייה' } });

    // Reject fixed component that is a COMBO
    const res1 = await callRoute(setComboComponentsRoute, {
      method: 'PUT',
      url: `/api/admin/products/${combo.product_id}/combo`,
      cookie: adminTok,
      params: { id: String(combo.product_id) },
      body: {
        components: [
          { slotLabel: 'עיקרית', fixedProductId: hotdogCombo.product_id, choiceCategoryId: null },
        ],
      },
    });
    expect(res1.status).toBe(400);
    expect(res1.json.error.code).toBe('INVALID_COMBO');

    // Reject setComboComponents on a SINGLE product
    const res2 = await callRoute(setComboComponentsRoute, {
      method: 'PUT',
      url: `/api/admin/products/${singleBurger.product_id}/combo`,
      cookie: adminTok,
      params: { id: String(singleBurger.product_id) },
      body: {
        components: [
          { slotLabel: 'שתייה', fixedProductId: null, choiceCategoryId: drinksCat.category_id },
        ],
      },
    });
    expect(res2.status).toBe(400);
    expect(res2.json.error.code).toBe('INVALID_COMBO');

    // Reject choiceCategoryId equal to the combo's own category
    const combosCat = await testPrisma.categories.findUniqueOrThrow({ where: { name: 'עסקיות' } });
    const resOwnCat = await callRoute(setComboComponentsRoute, {
      method: 'PUT',
      url: `/api/admin/products/${combo.product_id}/combo`,
      cookie: adminTok,
      params: { id: String(combo.product_id) },
      body: {
        components: [
          { slotLabel: 'עסקית', fixedProductId: null, choiceCategoryId: combosCat.category_id },
        ],
      },
    });
    expect(resOwnCat.status).toBe(400);
    expect(resOwnCat.json.error.code).toBe('INVALID_COMBO');

    // Success case: sets 2 components in order
    const res3 = await callRoute(setComboComponentsRoute, {
      method: 'PUT',
      url: `/api/admin/products/${combo.product_id}/combo`,
      cookie: adminTok,
      params: { id: String(combo.product_id) },
      body: {
        components: [
          { slotLabel: 'מנה עיקרית', fixedProductId: singleBurger.product_id, choiceCategoryId: null },
          { slotLabel: 'שתייה קלה', fixedProductId: null, choiceCategoryId: drinksCat.category_id },
        ],
      },
    });
    expect(res3.status).toBe(200);
    expect(res3.json.product.comboComponents.length).toBe(2);
    expect(res3.json.product.comboComponents[0].slotLabel).toBe('מנה עיקרית');
    expect(res3.json.product.comboComponents[0].sortOrder).toBe(1);
    expect(res3.json.product.comboComponents[1].slotLabel).toBe('שתייה קלה');
    expect(res3.json.product.comboComponents[1].sortOrder).toBe(2);
  });

  it('toppings: creates topping, updates price/availability, rejects duplicate (kind, name) with 409', async () => {
    // Create new topping
    const res1 = await callRoute(createToppingRoute, {
      method: 'POST',
      url: '/api/admin/toppings',
      cookie: adminTok,
      body: {
        name: 'רוטב שום',
        kind: 'SAUCE',
        extraPriceAgorot: 150,
      },
    });
    expect(res1.status).toBe(201);
    expect(res1.json.topping.name).toBe('רוטב שום');
    expect(res1.json.topping.extraPriceAgorot).toBe(150);
    expect(res1.json.topping.isAvailable).toBe(true);

    const toppingId = res1.json.topping.id;

    // Update price and availability
    const res2 = await callRoute(updateToppingRoute, {
      method: 'PATCH',
      url: `/api/admin/toppings/${toppingId}`,
      cookie: adminTok,
      params: { id: String(toppingId) },
      body: {
        extraPriceAgorot: 200,
        isAvailable: false,
      },
    });
    expect(res2.status).toBe(200);
    expect(res2.json.topping.extraPriceAgorot).toBe(200);
    expect(res2.json.topping.isAvailable).toBe(false);

    // Duplicate (kind, name)
    const dupRes = await callRoute(createToppingRoute, {
      method: 'POST',
      url: '/api/admin/toppings',
      cookie: adminTok,
      body: {
        name: ' רוטב שום ',
        kind: 'SAUCE',
        extraPriceAgorot: 300,
      },
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.json.error.code).toBe('DUPLICATE_NAME');
  });

  it('all admin endpoints return 403 for student and 401 for guest', async () => {
    const endpoints: Array<{ method: 'GET' | 'POST' | 'PATCH' | 'PUT'; url: string; body?: any; params?: any }> = [
      { method: 'GET', url: '/api/admin/products' },
      { method: 'POST', url: '/api/admin/products', body: { categoryId: 1, name: 'x', priceAgorot: 100 } },
      { method: 'PATCH', url: '/api/admin/products/1', params: { id: '1' }, body: { priceAgorot: 100 } },
      { method: 'PUT', url: '/api/admin/products/1/toppings', params: { id: '1' }, body: { toppingIds: [] } },
      { method: 'PUT', url: '/api/admin/products/1/combo', params: { id: '1' }, body: { components: [{ slotLabel: 'x', fixedProductId: 1, choiceCategoryId: null }] } },
      { method: 'POST', url: '/api/admin/toppings', body: { name: 'x', kind: 'SAUCE', extraPriceAgorot: 0 } },
      { method: 'PATCH', url: '/api/admin/toppings/1', params: { id: '1' }, body: { isAvailable: false } },
    ];

    const getHandler = (ep: typeof endpoints[0]) => {
      if (ep.url === '/api/admin/products') {
        return ep.method === 'GET' ? getAdminProductsRoute : createProductRoute;
      }
      if (ep.url.startsWith('/api/admin/products/1/toppings')) return setProductToppingsRoute;
      if (ep.url.startsWith('/api/admin/products/1/combo')) return setComboComponentsRoute;
      if (ep.url.startsWith('/api/admin/products/1')) return updateProductRoute;
      if (ep.url === '/api/admin/toppings') return createToppingRoute;
      if (ep.url.startsWith('/api/admin/toppings/1')) return updateToppingRoute;
      throw new Error(`Unknown endpoint: ${ep.url}`);
    };

    for (const ep of endpoints) {
      const handler = getHandler(ep);

      // Student -> 403
      const sRes = await callRoute(handler, {
        method: ep.method,
        url: ep.url,
        cookie: studentTok,
        body: ep.body,
        params: ep.params,
      });
      expect(sRes.status).toBe(403);
      expect(sRes.json.error.code).toBe('FORBIDDEN');

      // Guest -> 401
      const gRes = await callRoute(handler, {
        method: ep.method,
        url: ep.url,
        body: ep.body,
        params: ep.params,
      });
      expect(gRes.status).toBe(401);
      expect(gRes.json.error.code).toBe('UNAUTHENTICATED');
    }
  });
});

