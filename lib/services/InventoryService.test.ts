// lib/services/InventoryService.test.ts — unit tests for InventoryService query count & menu mapping.

import { describe, it, expect, vi } from 'vitest';
import type { Db } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  Prisma: { sql: () => null },
}));

import { InventoryService } from './InventoryService';

describe('InventoryService.getMenu', () => {
  it('executes a single Prisma findMany query regardless of product count (no N+1)', async () => {
    const makeProduct = (id: number) => ({
      product_id: id,
      category_id: 1,
      name: `Product ${id}`,
      description: null,
      price_agorot: 1000,
      product_type: 'SINGLE' as const,
      accepts_voucher: false,
      stock_status: 'IN_STOCK' as const,
      stock_count: null,
      is_archived: false,
      sort_order: id,
      toppings: [],
      combo_components: [],
    });

    const findManyMock = vi.fn().mockResolvedValueOnce([
      {
        category_id: 1,
        name: 'Cat',
        sort_order: 1,
        allows_toppings: true,
        allows_sauces: true,
        products: [makeProduct(1)],
      },
    ]);

    const fakeDb = {
      categories: { findMany: findManyMock },
    } as unknown as Db;

    const service = new InventoryService(fakeDb);
    const res1 = await service.getMenu();
    expect(res1.categories[0].products).toHaveLength(1);
    expect(findManyMock).toHaveBeenCalledTimes(1);

    findManyMock.mockClear();
    findManyMock.mockResolvedValueOnce([
      {
        category_id: 1,
        name: 'Cat',
        sort_order: 1,
        allows_toppings: true,
        allows_sauces: true,
        products: [1, 2, 3, 4, 5, 6].map(makeProduct),
      },
    ]);

    const res2 = await service.getMenu();
    expect(res2.categories[0].products).toHaveLength(6);
    expect(findManyMock).toHaveBeenCalledTimes(1);
  });
});
