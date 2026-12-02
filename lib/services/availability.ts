// lib/services/availability.ts — pure availability calculation functions.
// Isomorphic / pure: no imports from lib/db or server-only runtime code.

import type { StockStatus, ToppingKind } from '@/lib/contracts/api';

export type StockLike = {
  is_archived: boolean;
  stock_status: StockStatus;
  stock_count: number | null;
};

export type ComboComponentLike =
  | { kind: 'FIXED'; product: StockLike | null } // null = product missing
  | { kind: 'CHOICE'; options: StockLike[] }; // SINGLE, non-archived products of the category

/**
 * Checks whether a single product is available for ordering.
 * Available if: not archived AND (IN_STOCK OR (LIMITED with stock_count > 0)).
 */
export function isSingleAvailable(p: StockLike): boolean {
  if (p.is_archived) return false;
  if (p.stock_status === 'IN_STOCK') return true;
  if (p.stock_status === 'LIMITED') {
    return typeof p.stock_count === 'number' && p.stock_count > 0;
  }
  return false;
}

/**
 * Checks whether a combo product is available for ordering.
 * Available if:
 * - combo is IN_STOCK and not archived
 * - combo has at least one component
 * - every FIXED component is available (exists, not archived, and isSingleAvailable)
 * - every CHOICE component has at least one available option
 */
export function isComboAvailable(combo: StockLike, components: ComboComponentLike[]): boolean {
  if (combo.is_archived) return false;
  if (combo.stock_status !== 'IN_STOCK') return false;
  if (!components || components.length === 0) return false;

  for (const component of components) {
    if (component.kind === 'FIXED') {
      if (!component.product || component.product.is_archived || !isSingleAvailable(component.product)) {
        return false;
      }
    } else if (component.kind === 'CHOICE') {
      if (!component.options || component.options.length === 0) {
        return false;
      }
      const hasAvailableOption = component.options.some(
        (opt) => !opt.is_archived && isSingleAvailable(opt),
      );
      if (!hasAvailableOption) {
        return false;
      }
    } else {
      return false;
    }
  }

  return true;
}

/**
 * Returns allowed topping kinds based on category permissions.
 * Ordered with TOPPING first, then SAUCE.
 */
export function allowedToppingKinds(c: {
  allows_toppings: boolean;
  allows_sauces: boolean;
}): ToppingKind[] {
  const kinds: ToppingKind[] = [];
  if (c.allows_toppings) kinds.push('TOPPING');
  if (c.allows_sauces) kinds.push('SAUCE');
  return kinds;
}

