import { describe, it, expect, beforeEach } from 'vitest';
import { GET as getMenuRoute } from '@/app/api/menu/route';
import { GET as getAdminProductsRoute } from '@/app/api/admin/products/route';
import { PATCH as updateProductRoute } from '@/app/api/admin/products/[id]/route';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';
import { adminCookie, createStudent } from '@/tests/helpers/auth';

describe('Run 04 — Menu (student) & availability', () => {
  let studentTok: string;
  let adminTok: string;

  beforeEach(async () => {
    await resetDatabase();
    const student = await createStudent();
    studentTok = student.cookie;
    adminTok = await adminCookie();
  });

  it('student receives 4 categories with correctly scoped toppings and sauces', async () => {
    const res = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });

    expect(res.status).toBe(200);
    const categories = res.json.categories;
    expect(categories.length).toBe(4);

    const mainCategory = categories.find((c: any) => c.name === 'מנות עיקריות');
    expect(mainCategory).toBeDefined();

    const burger = mainCategory.products.find((p: any) => p.name === 'המבורגר');
    const hotdog = mainCategory.products.find((p: any) => p.name === 'נקניקייה');
    expect(burger).toBeDefined();
    expect(hotdog).toBeDefined();

    // Burger has 4 toppings and 4 sauces = 8 toppings
    const burgerToppings = burger.toppings.filter((t: any) => t.kind === 'TOPPING');
    const burgerSauces = burger.toppings.filter((t: any) => t.kind === 'SAUCE');
    expect(burgerToppings.length).toBe(4);
    expect(burgerSauces.length).toBe(4);

    // Sides category (צ'יפס ותוספות) allows only sauces
    const sidesCategory = categories.find((c: any) => c.name === "צ'יפס ותוספות");
    expect(sidesCategory).toBeDefined();
    const fries = sidesCategory.products.find((p: any) => p.name === "צ'יפס");
    expect(fries).toBeDefined();
    const friesToppings = fries.toppings.filter((t: any) => t.kind === 'TOPPING');
    const friesSauces = fries.toppings.filter((t: any) => t.kind === 'SAUCE');
    expect(friesToppings.length).toBe(0);
    expect(friesSauces.length).toBe(4);

    // Drinks category allows neither
    const drinksCategory = categories.find((c: any) => c.name === 'שתייה');
    expect(drinksCategory).toBeDefined();
    const cola = drinksCategory.products.find((p: any) => p.name === 'קולה');
    expect(cola).toBeDefined();
    expect(cola.toppings.length).toBe(0);
  });

  it('burger combo has 3 ordered components and choice component with 3 drinks; available: true', async () => {
    const res = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });

    const combosCategory = res.json.categories.find((c: any) => c.name === 'עסקיות');
    expect(combosCategory).toBeDefined();

    const burgerCombo = combosCategory.products.find((p: any) => p.name === 'עסקית המבורגר');
    expect(burgerCombo).toBeDefined();
    expect(burgerCombo.available).toBe(true);
    expect(burgerCombo.toppings).toEqual([]);
    expect(burgerCombo.comboComponents.length).toBe(3);

    // Check components sort order
    expect(burgerCombo.comboComponents[0].sortOrder).toBe(1);
    expect(burgerCombo.comboComponents[0].kind).toBe('FIXED');
    expect(burgerCombo.comboComponents[0].fixedProduct.name).toBe('המבורגר');

    expect(burgerCombo.comboComponents[1].sortOrder).toBe(2);
    expect(burgerCombo.comboComponents[1].kind).toBe('FIXED');
    expect(burgerCombo.comboComponents[1].fixedProduct.name).toBe('צ\'יפס');

    expect(burgerCombo.comboComponents[2].sortOrder).toBe(3);
    expect(burgerCombo.comboComponents[2].kind).toBe('CHOICE');
    expect(burgerCombo.comboComponents[2].fixedProduct).toBeNull();
    expect(burgerCombo.comboComponents[2].options.length).toBe(3);
  });

  it('admin calling GET /api/menu gets 403, guest gets 401', async () => {
    const adminRes = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: adminTok,
    });
    expect(adminRes.status).toBe(403);
    expect(adminRes.json.error.code).toBe('FORBIDDEN');

    const guestRes = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
    });
    expect(guestRes.status).toBe(401);
    expect(guestRes.json.error.code).toBe('UNAUTHENTICATED');
  });

  it('when cola is OUT_OF_STOCK, cola is unavailable but combo remains available', async () => {
    const cola = await testPrisma.products.findFirstOrThrow({ where: { name: 'קולה' } });
    await testPrisma.products.update({
      where: { product_id: cola.product_id },
      data: { stock_status: 'OUT_OF_STOCK' },
    });

    const res = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });

    const drinksCat = res.json.categories.find((c: any) => c.name === 'שתייה');
    const colaDto = drinksCat.products.find((p: any) => p.name === 'קולה');
    expect(colaDto.available).toBe(false);

    const combosCat = res.json.categories.find((c: any) => c.name === 'עסקיות');
    const burgerCombo = combosCat.products.find((p: any) => p.name === 'עסקית המבורגר');
    expect(burgerCombo.available).toBe(true);
  });

  it('when all 3 drinks are out of stock, both combos become available: false', async () => {
    await testPrisma.products.updateMany({
      where: { name: { in: ['קולה', 'קולה זירו', 'ספרייט'] } },
      data: { stock_status: 'OUT_OF_STOCK' },
    });

    const res = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });

    const combosCat = res.json.categories.find((c: any) => c.name === 'עסקיות');
    for (const combo of combosCat.products) {
      expect(combo.available).toBe(false);
    }
  });

  it('burger LIMITED with 0: burger available: false, stockCount: 0, and burger combo available: false', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    await testPrisma.products.update({
      where: { product_id: burger.product_id },
      data: { stock_status: 'LIMITED', stock_count: 0 },
    });

    const res = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });

    const mainCat = res.json.categories.find((c: any) => c.name === 'מנות עיקריות');
    const burgerDto = mainCat.products.find((p: any) => p.name === 'המבורגר');
    expect(burgerDto.available).toBe(false);
    expect(burgerDto.stockCount).toBe(0);

    const combosCat = res.json.categories.find((c: any) => c.name === 'עסקיות');
    const burgerCombo = combosCat.products.find((p: any) => p.name === 'עסקית המבורגר');
    expect(burgerCombo.available).toBe(false);
  });

  it('unavailable topping "חסה" does not appear in menu, but appears in admin products with isAvailable: false', async () => {
    const lettuce = await testPrisma.toppings.findFirstOrThrow({ where: { name: 'חסה' } });
    await testPrisma.toppings.update({
      where: { topping_id: lettuce.topping_id },
      data: { is_available: false },
    });

    const menuRes = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });
    const mainCat = menuRes.json.categories.find((c: any) => c.name === 'מנות עיקריות');
    const burgerDto = mainCat.products.find((p: any) => p.name === 'המבורגר');
    expect(burgerDto.toppings.some((t: any) => t.name === 'חסה')).toBe(false);

    const adminRes = await callRoute(getAdminProductsRoute, {
      method: 'GET',
      url: '/api/admin/products',
      cookie: adminTok,
    });
    const adminLettuce = adminRes.json.toppings.find((t: any) => t.name === 'חסה');
    expect(adminLettuce).toBeDefined();
    expect(adminLettuce.isAvailable).toBe(false);
  });

  it('new combo without components does not appear in menu, but appears in admin products', async () => {
    const combosCat = await testPrisma.categories.findUniqueOrThrow({ where: { name: 'עסקיות' } });
    await testPrisma.products.create({
      data: {
        category_id: combosCat.category_id,
        name: 'עסקית פיצה',
        price_agorot: 4500,
        product_type: 'COMBO',
        stock_status: 'IN_STOCK',
        sort_order: 99,
      },
    });

    const menuRes = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });
    const menuCombosCat = menuRes.json.categories.find((c: any) => c.name === 'עסקיות');
    expect(menuCombosCat.products.some((p: any) => p.name === 'עסקית פיצה')).toBe(false);

    const adminRes = await callRoute(getAdminProductsRoute, {
      method: 'GET',
      url: '/api/admin/products',
      cookie: adminTok,
    });
    const adminCombosCat = adminRes.json.categories.find((c: any) => c.name === 'עסקיות');
    expect(adminCombosCat.products.some((p: any) => p.name === 'עסקית פיצה')).toBe(true);
  });

  it('archived product does not appear in any list and PATCH on it returns 404', async () => {
    const hotdog = await testPrisma.products.findFirstOrThrow({ where: { name: 'נקניקייה' } });
    await testPrisma.products.update({
      where: { product_id: hotdog.product_id },
      data: { is_archived: true },
    });

    const menuRes = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });
    const mainCat = menuRes.json.categories.find((c: any) => c.name === 'מנות עיקריות');
    expect(mainCat.products.some((p: any) => p.name === 'נקניקייה')).toBe(false);

    const adminRes = await callRoute(getAdminProductsRoute, {
      method: 'GET',
      url: '/api/admin/products',
      cookie: adminTok,
    });
    const adminMainCat = adminRes.json.categories.find((c: any) => c.name === 'מנות עיקריות');
    expect(adminMainCat.products.some((p: any) => p.name === 'נקניקייה')).toBe(false);

    const patchRes = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${hotdog.product_id}`,
      cookie: adminTok,
      params: { id: String(hotdog.product_id) },
      body: { priceAgorot: 2500 },
    });
    expect(patchRes.status).toBe(404);
  });

  it('archiving a fixed combo component is allowed and makes that combo unavailable', async () => {
    const burger = await testPrisma.products.findFirstOrThrow({ where: { name: 'המבורגר' } });
    const archiveRes = await callRoute(updateProductRoute, {
      method: 'PATCH',
      url: `/api/admin/products/${burger.product_id}`,
      cookie: adminTok,
      params: { id: String(burger.product_id) },
      body: { isArchived: true },
    });
    expect(archiveRes.status).toBe(200);

    const menuRes = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });
    const combosCat = menuRes.json.categories.find((c: any) => c.name === 'עסקיות');
    const burgerCombo = combosCat.products.find((p: any) => p.name === 'עסקית המבורגר');
    expect(burgerCombo).toBeDefined();
    expect(burgerCombo.available).toBe(false);
  });

  it('GET /api/menu returns all newly added products without issues', async () => {
    const mainCat = await testPrisma.categories.findUniqueOrThrow({ where: { name: 'מנות עיקריות' } });
    for (let i = 1; i <= 5; i++) {
      await testPrisma.products.create({
        data: {
          category_id: mainCat.category_id,
          name: `מוצר בדיקה ${i}`,
          price_agorot: 1500,
          product_type: 'SINGLE',
          sort_order: 50 + i,
        },
      });
    }

    const resAfter = await callRoute(getMenuRoute, {
      method: 'GET',
      url: '/api/menu',
      cookie: studentTok,
    });
    expect(resAfter.status).toBe(200);
    const updatedMain = resAfter.json.categories.find((c: any) => c.name === 'מנות עיקריות');
    for (let i = 1; i <= 5; i++) {
      expect(updatedMain.products.some((p: any) => p.name === `מוצר בדיקה ${i}`)).toBe(true);
    }
  });
});

