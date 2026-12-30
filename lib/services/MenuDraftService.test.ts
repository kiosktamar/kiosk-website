// lib/services/MenuDraftService.test.ts — the model is replaced by a fake; no network calls.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@/lib/db';
import { BaseService } from './BaseService';
import { MenuDraftService, type ExtractedItem } from './MenuDraftService';

const db = {
  categories: { findMany: async () => [{ category_id: 1, name: 'מנות עיקריות' }] },
} as unknown as Db;

const item: ExtractedItem = {
  name: ' טוסט גבינה ',
  categoryId: 1,
  priceShekels: 15.5,
  productType: 'SINGLE',
  description: ' עם זיתים ',
};
const draftFrom = (changes: Partial<ExtractedItem>) =>
  new MenuDraftService(db, async () => ({ ...item, ...changes })).createDraft('טקסט');

describe('MenuDraftService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('inherits from BaseService and passes the text and DB categories to the model', async () => {
    const extract = vi.fn().mockResolvedValue(item);
    const service = new MenuDraftService(db, extract);
    expect(service).toBeInstanceOf(BaseService);
    expect(await service.createDraft('טוסט ב-15.5')).toEqual({
      name: 'טוסט גבינה',
      categoryId: 1,
      priceAgorot: 1550,
      productType: 'SINGLE',
      description: 'עם זיתים',
    });
    expect(extract).toHaveBeenCalledWith('טוסט ב-15.5', [{ id: 1, name: 'מנות עיקריות' }]);
  });

  it('drops values the database or the system limits do not allow', async () => {
    expect((await draftFrom({ categoryId: 77 })).categoryId).toBeNull();
    expect((await draftFrom({ priceShekels: -3 })).priceAgorot).toBeNull();
    expect((await draftFrom({ priceShekels: 5000 })).priceAgorot).toBeNull();
    expect((await draftFrom({ name: 'א'.repeat(90) })).name).toHaveLength(40);
  });

  it('reports text that is not a menu item', async () => {
    await expect(draftFrom({ name: null })).rejects.toMatchObject({ code: 'AI_NO_MENU_ITEM' });
  });

  it('turns any model failure into AI_UNAVAILABLE', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const service = new MenuDraftService(db, async () => {
      throw new Error('no key');
    });
    await expect(service.createDraft('טקסט')).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
  });
});
