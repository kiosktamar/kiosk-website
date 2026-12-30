import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { POST as createCategoryRoute } from '@/app/api/admin/categories/route';
import {
  DELETE as deleteCategoryRoute,
  PATCH as updateCategoryRoute,
} from '@/app/api/admin/categories/[id]/route';
import { GET as getProductsRoute, POST as createProductRoute } from '@/app/api/admin/products/route';
import {
  DELETE as deleteProductRoute,
  PATCH as updateProductRoute,
} from '@/app/api/admin/products/[id]/route';
import { GET as exportRoute } from '@/app/api/admin/stats/sales/export/route';
import { POST as createToppingRoute } from '@/app/api/admin/toppings/route';
import {
  DELETE as deleteToppingRoute,
  PATCH as updateToppingRoute,
} from '@/app/api/admin/toppings/[id]/route';
import type { AdminProductsResponse } from '@/lib/contracts/api';
import { seedDatabase } from '@/prisma/seed-data';
import { adminCookie, createStudent } from '@/tests/helpers/auth';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute, type CallOptions } from '@/tests/helpers/request';

describe('adding, editing and removing menu items', () => {
  let cookie: string;

  const send = (
    handler: Parameters<typeof callRoute>[0],
    method: CallOptions['method'],
    body?: unknown,
    id?: number,
  ) => callRoute(handler, { method, url: '/api/admin/test', params: { id: String(id) }, cookie, body });
  const removeProduct = (id: number) => send(deleteProductRoute, 'DELETE', undefined, id);
  const removeTopping = (id: number) => send(deleteToppingRoute, 'DELETE', undefined, id);
  const removeCategory = (id: number) => send(deleteCategoryRoute, 'DELETE', undefined, id);
  const inventory = async () => (await send(getProductsRoute, 'GET')).json as AdminProductsResponse;
  const product = (name: string) => testPrisma.products.findFirstOrThrow({ where: { name } });
  const category = (name: string) => testPrisma.categories.findFirstOrThrow({ where: { name } });

  /** A paid order of one product with one topping. */
  const orderOf = async (productId: number, toppingId?: number) => {
    const student = await createStudent();
    const p = await testPrisma.products.findUniqueOrThrow({ where: { product_id: productId } });
    await testPrisma.orders.create({
      data: {
        order_code: 'dlt2',
        user_id: student.id,
        status: 'PAID',
        closed_at: new Date(),
        total_agorot: 1000,
        cash_due_agorot: 1000,
        voucher_count: 0,
        items: {
          create: {
            product_id: productId,
            product_name: p.name,
            unit_price_agorot: 1000,
            quantity: 1,
            payment_method: 'CASH',
            line_total_agorot: 1000,
            toppings: toppingId
              ? { create: { topping_id: toppingId, topping_name: 'x', extra_price_agorot: 0 } }
              : undefined,
          },
        },
      },
    });
  };

  beforeEach(async () => {
    await resetDatabase();
    cookie = await adminCookie();
  });

  it('product: a never-ordered one is deleted from the table; a second delete is 404', async () => {
    const { product_id } = await product('ספרייט');
    expect((await removeProduct(product_id)).status).toBe(200);
    expect(await testPrisma.products.count({ where: { product_id } })).toBe(0);
    expect((await removeProduct(product_id)).status).toBe(404);
  });

  it('product: an ordered one disappears, stays in the report, and its name is free again', async () => {
    const old = await product('קולה');
    await orderOf(old.product_id);
    expect((await removeProduct(old.product_id)).status).toBe(200);

    const drinks = (await inventory()).categories.find((c) => c.id === old.category_id)!;
    expect(drinks.products.map((p) => p.name)).not.toContain('קולה');

    const again = await send(createProductRoute, 'POST', {
      categoryId: old.category_id,
      name: 'קולה',
      priceAgorot: 900,
    });
    expect(again.status).toBe(201);
    expect(again.json.product.id).not.toBe(old.product_id);

    const file = await exportRoute(
      new NextRequest('http://localhost:3000/api/admin/stats/sales/export?days=7&sort=UNITS', {
        headers: { cookie: `kt_session=${cookie}` },
      }),
      { params: Promise.resolve({}) },
    );
    expect(file.status).toBe(200);
    expect(file.headers.get('content-disposition')).toMatch(/^attachment; filename="sales-.*\.csv"$/);
    expect(await file.text()).toContain('"קולה","שתייה",1,1,1,10');
  });

  it('product: refused while a combo contains it, allowed after the combo is removed', async () => {
    const burger = await product('המבורגר');
    const refused = await removeProduct(burger.product_id);
    expect(refused.status).toBe(409);
    expect(refused.json.error.code).toBe('USED_IN_COMBO');
    expect(refused.json.error.message).toContain('עסקית המבורגר');

    const combo = await product('עסקית המבורגר');
    await orderOf(combo.product_id); // so the combo is archived and not deleted
    expect((await removeProduct(combo.product_id)).status).toBe(200);
    expect((await removeProduct(burger.product_id)).status).toBe(200);
  });

  it('product: name and description can be edited, but not to a name that is taken', async () => {
    const { product_id } = await product('ספרייט');
    const edit = (body: unknown) => send(updateProductRoute, 'PATCH', body, product_id);
    const res = await edit({ name: ' סודה ', description: 'קר' });
    expect(res.json.product).toMatchObject({ name: 'סודה', description: 'קר' });
    expect((await edit({ description: null })).json.product).toMatchObject({ name: 'סודה', description: null });
    expect((await edit({ name: 'קולה' })).json.error.code).toBe('DUPLICATE_NAME');
  });

  it('topping: removed from every product whether or not it was ordered', async () => {
    const [ordered, unused] = await testPrisma.toppings.findMany({ orderBy: { topping_id: 'asc' } });
    await orderOf((await product('המבורגר')).product_id, ordered.topping_id);

    for (const t of [ordered, unused]) {
      expect((await removeTopping(t.topping_id)).status).toBe(200);
      expect(await testPrisma.productToppings.count({ where: { topping_id: t.topping_id } })).toBe(0);
      expect((await removeTopping(t.topping_id)).status).toBe(404);
      expect((await send(updateToppingRoute, 'PATCH', { isAvailable: true }, t.topping_id)).status).toBe(404);
    }
    const ids = (await inventory()).toppings.map((t) => t.id);
    expect(ids).not.toContain(ordered.topping_id);
    expect(ids).not.toContain(unused.topping_id);
    expect(await testPrisma.toppings.count({ where: { topping_id: ordered.topping_id } })).toBe(1);
    expect(await testPrisma.toppings.count({ where: { topping_id: unused.topping_id } })).toBe(0);

    const again = await send(createToppingRoute, 'POST', {
      name: ordered.name,
      kind: ordered.kind,
      extraPriceAgorot: 0,
    });
    expect(again.status).toBe(201);
  });

  it('category: can be added, edited and deleted', async () => {
    const body = { name: 'קינוחים', allowsToppings: true, allowsSauces: false };
    const created = await send(createCategoryRoute, 'POST', body);
    expect(created.status).toBe(201);
    expect(created.json.category).toMatchObject({ ...body, sortOrder: 5 });
    expect((await send(createCategoryRoute, 'POST', body)).json.error.code).toBe('DUPLICATE_NAME');

    const id = created.json.category.id;
    const renamed = await send(updateCategoryRoute, 'PATCH', { name: 'מתוקים' }, id);
    expect(renamed.json.category).toMatchObject({ name: 'מתוקים', allowsToppings: true });
    expect((await send(updateCategoryRoute, 'PATCH', { name: 'שתייה' }, id)).json.error.code).toBe(
      'DUPLICATE_NAME',
    );
    expect((await removeCategory(id)).status).toBe(200);
    expect(await testPrisma.categories.count({ where: { category_id: id } })).toBe(0);
  });

  it('category: turning toppings off unassigns them from its products and keeps the sauces', async () => {
    const main = await category('מנות עיקריות');
    await send(updateCategoryRoute, 'PATCH', { allowsToppings: false }, main.category_id);
    const links = await testPrisma.productToppings.findMany({
      where: { product: { category_id: main.category_id } },
      include: { topping: true },
    });
    expect(new Set(links.map((l) => l.topping.kind))).toEqual(new Set(['SAUCE']));
  });

  it('category: refused with products or while a combo offers it; archived when it has history', async () => {
    const drinks = await category('שתייה');
    expect((await removeCategory(drinks.category_id)).json.error.code).toBe('CATEGORY_NOT_EMPTY');

    await orderOf((await product('קולה')).product_id);
    for (const name of ['קולה', 'קולה זירו', 'ספרייט']) await removeProduct((await product(name)).product_id);
    expect((await removeCategory(drinks.category_id)).json.error.code).toBe('USED_IN_COMBO');

    for (const name of ['עסקית המבורגר', 'עסקית נקניקייה']) await removeProduct((await product(name)).product_id);
    expect((await removeCategory(drinks.category_id)).status).toBe(200);
    expect((await inventory()).categories.map((c) => c.name)).not.toContain('שתייה');
    expect(await testPrisma.categories.count({ where: { category_id: drinks.category_id } })).toBe(1);

    const add = await send(createProductRoute, 'POST', {
      categoryId: drinks.category_id,
      name: 'מים',
      priceAgorot: 500,
    });
    expect(add.status).toBe(404);
  });

  it('running the seed again does not bring removed items back', async () => {
    await removeProduct((await product('ספרייט')).product_id);
    await seedDatabase(testPrisma, { adminPhone: '0500000000', adminPassword: 'admin-password-123' });
    expect(await testPrisma.products.count({ where: { name: 'ספרייט' } })).toBe(0);
  });
});
