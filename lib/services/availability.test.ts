// lib/services/availability.test.ts — unit tests for pure availability calculations.

import { describe, it, expect } from 'vitest';
import {
  isSingleAvailable,
  isComboAvailable,
  allowedToppingKinds,
  type StockLike,
  type ComboComponentLike,
} from './availability';

describe('availability', () => {
  describe('isSingleAvailable', () => {
    it('returns true for IN_STOCK non-archived product', () => {
      expect(
        isSingleAvailable({ is_archived: false, stock_status: 'IN_STOCK', stock_count: null }),
      ).toBe(true);
    });

    it('returns false for archived product even if IN_STOCK', () => {
      expect(
        isSingleAvailable({ is_archived: true, stock_status: 'IN_STOCK', stock_count: null }),
      ).toBe(false);
    });

    it('returns true for LIMITED product with positive stock count', () => {
      expect(
        isSingleAvailable({ is_archived: false, stock_status: 'LIMITED', stock_count: 5 }),
      ).toBe(true);
      expect(
        isSingleAvailable({ is_archived: false, stock_status: 'LIMITED', stock_count: 1 }),
      ).toBe(true);
    });

    it('returns false for LIMITED product with 0 or negative or null stock count', () => {
      expect(
        isSingleAvailable({ is_archived: false, stock_status: 'LIMITED', stock_count: 0 }),
      ).toBe(false);
      expect(
        isSingleAvailable({ is_archived: false, stock_status: 'LIMITED', stock_count: -1 }),
      ).toBe(false);
      expect(
        isSingleAvailable({ is_archived: false, stock_status: 'LIMITED', stock_count: null }),
      ).toBe(false);
    });

    it('returns false for OUT_OF_STOCK product', () => {
      expect(
        isSingleAvailable({ is_archived: false, stock_status: 'OUT_OF_STOCK', stock_count: null }),
      ).toBe(false);
    });
  });

  describe('isComboAvailable', () => {
    const baseCombo: StockLike = {
      is_archived: false,
      stock_status: 'IN_STOCK',
      stock_count: null,
    };

    const inStockProduct: StockLike = {
      is_archived: false,
      stock_status: 'IN_STOCK',
      stock_count: null,
    };

    const outOfStockProduct: StockLike = {
      is_archived: false,
      stock_status: 'OUT_OF_STOCK',
      stock_count: null,
    };

    it('returns false if combo itself is archived', () => {
      const comp: ComboComponentLike = { kind: 'FIXED', product: inStockProduct };
      expect(
        isComboAvailable({ ...baseCombo, is_archived: true }, [comp]),
      ).toBe(false);
    });

    it('returns false if combo stock status is not IN_STOCK', () => {
      const comp: ComboComponentLike = { kind: 'FIXED', product: inStockProduct };
      expect(
        isComboAvailable({ ...baseCombo, stock_status: 'OUT_OF_STOCK' }, [comp]),
      ).toBe(false);
    });

    it('returns false if combo has zero components', () => {
      expect(isComboAvailable(baseCombo, [])).toBe(false);
    });

    it('returns true when all FIXED and CHOICE components are available', () => {
      const components: ComboComponentLike[] = [
        { kind: 'FIXED', product: inStockProduct },
        { kind: 'CHOICE', options: [outOfStockProduct, inStockProduct] },
      ];
      expect(isComboAvailable(baseCombo, components)).toBe(true);
    });

    it('returns false if a FIXED component is missing or unavailable', () => {
      const components1: ComboComponentLike[] = [
        { kind: 'FIXED', product: null },
      ];
      expect(isComboAvailable(baseCombo, components1)).toBe(false);

      const components2: ComboComponentLike[] = [
        { kind: 'FIXED', product: outOfStockProduct },
      ];
      expect(isComboAvailable(baseCombo, components2)).toBe(false);

      const components3: ComboComponentLike[] = [
        { kind: 'FIXED', product: { ...inStockProduct, is_archived: true } },
      ];
      expect(isComboAvailable(baseCombo, components3)).toBe(false);
    });

    it('returns false if a CHOICE component has no available options', () => {
      const components1: ComboComponentLike[] = [
        { kind: 'FIXED', product: inStockProduct },
        { kind: 'CHOICE', options: [outOfStockProduct] },
      ];
      expect(isComboAvailable(baseCombo, components1)).toBe(false);

      const components2: ComboComponentLike[] = [
        { kind: 'CHOICE', options: [] },
      ];
      expect(isComboAvailable(baseCombo, components2)).toBe(false);
    });
  });

  describe('allowedToppingKinds', () => {
    it('returns [TOPPING, SAUCE] when both are allowed', () => {
      expect(allowedToppingKinds({ allows_toppings: true, allows_sauces: true })).toEqual([
        'TOPPING',
        'SAUCE',
      ]);
    });

    it('returns [TOPPING] when only toppings are allowed', () => {
      expect(allowedToppingKinds({ allows_toppings: true, allows_sauces: false })).toEqual([
        'TOPPING',
      ]);
    });

    it('returns [SAUCE] when only sauces are allowed', () => {
      expect(allowedToppingKinds({ allows_toppings: false, allows_sauces: true })).toEqual([
        'SAUCE',
      ]);
    });

    it('returns [] when neither is allowed', () => {
      expect(allowedToppingKinds({ allows_toppings: false, allows_sauces: false })).toEqual([]);
    });
  });
});

