'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type {
  CreateOrderRequest,
  MenuCategoryDTO,
  MenuProductDTO,
  MenuResponse,
  OrderLineRequest,
  PaymentMethod,
} from '@/lib/contracts/api';
import { LINE_QTY_MAX, LINE_QTY_MIN, ORDER_UNITS_MAX } from '@/lib/contracts/limits';
import { OrderPricing, type PricingLineInput, type PricingLineResult, type PricingOrderResult } from '@/lib/domain/OrderPricing';
import { useSessionUser } from './session';
import { readJson, remove as removeStorage, writeJson } from './storage';

export interface CartComponent {
  componentId: number;
  productId?: number;
  toppingIds: number[];
}

export interface CartLine {
  lineId: string;
  productId: number;
  quantity: number;
  paymentMethod: PaymentMethod;
  toppingIds: number[];
  components?: CartComponent[];
}

export type AddResult = 'added' | 'merged' | 'limit';

export type CartLineProblem = 'REMOVED' | 'UNAVAILABLE' | null;

export interface ResolvedCartLine {
  line: CartLine;
  productName: string;
  customizationLines: string[];
  pricing: PricingLineResult;
  effectivePaymentMethod: PaymentMethod;
  canUseVoucher: boolean;
  problem: CartLineProblem;
  problemText: string | null;
}

export interface ResolvedCart {
  lines: ResolvedCartLine[];
  orderPricing: PricingOrderResult;
  hasProblems: boolean;
  voucherDowngradedLineIds: string[];
}

const REMOVED_TEXT = 'הפריט הוסר מהתפריט. הסר אותו כדי להמשיך';
const UNAVAILABLE_TEXT = 'אזל מהמלאי. הסר אותו כדי להמשיך';

function sortNumbers(nums: readonly number[]): number[] {
  return [...nums].sort((a, b) => a - b);
}

function normalizeComponents(components?: readonly CartComponent[]): CartComponent[] | undefined {
  if (!components || components.length === 0) return undefined;
  return [...components]
    .sort((a, b) => a.componentId - b.componentId)
    .map((c) => ({
      componentId: c.componentId,
      ...(c.productId !== undefined ? { productId: c.productId } : {}),
      toppingIds: sortNumbers(c.toppingIds),
    }));
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameComponents(a?: readonly CartComponent[], b?: readonly CartComponent[]): boolean {
  const lenA = a?.length ?? 0;
  const lenB = b?.length ?? 0;
  if (lenA !== lenB) return false;
  if (!a || !b) return true;
  for (let i = 0; i < lenA; i++) {
    if (a[i].componentId !== b[i].componentId) return false;
    if (a[i].productId !== b[i].productId) return false;
    if (!sameNumbers(a[i].toppingIds, b[i].toppingIds)) return false;
  }
  return true;
}

function createLineId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function cartUnits(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function addLine(
  lines: CartLine[],
  line: Omit<CartLine, 'lineId'>,
): { lines: CartLine[]; result: AddResult } {
  const normalizedToppings = sortNumbers(line.toppingIds);
  const normalizedComponents = normalizeComponents(line.components);
  const clampedIncomingQty = Math.min(LINE_QTY_MAX, Math.max(LINE_QTY_MIN, Math.floor(line.quantity)));

  const currentUnits = cartUnits(lines);

  const matchIndex = lines.findIndex(
    (existing) =>
      existing.productId === line.productId &&
      existing.paymentMethod === line.paymentMethod &&
      sameNumbers(existing.toppingIds, normalizedToppings) &&
      sameComponents(existing.components, normalizedComponents),
  );

  if (matchIndex !== -1) {
    const existing = lines[matchIndex];
    const nextQty = Math.min(LINE_QTY_MAX, existing.quantity + clampedIncomingQty);
    const delta = nextQty - existing.quantity;

    if (currentUnits + clampedIncomingQty > ORDER_UNITS_MAX && delta > 0) {
      return { lines, result: 'limit' };
    }
    if (currentUnits + delta > ORDER_UNITS_MAX) {
      return { lines, result: 'limit' };
    }

    if (delta === 0) {
      return { lines, result: 'merged' };
    }

    const nextLines = lines.map((item, idx) =>
      idx === matchIndex ? { ...item, quantity: nextQty } : item,
    );
    return { lines: nextLines, result: 'merged' };
  }

  if (currentUnits + clampedIncomingQty > ORDER_UNITS_MAX) {
    return { lines, result: 'limit' };
  }

  const newLine: CartLine = {
    lineId: createLineId(),
    productId: line.productId,
    quantity: clampedIncomingQty,
    paymentMethod: line.paymentMethod,
    toppingIds: normalizedToppings,
    ...(normalizedComponents ? { components: normalizedComponents } : {}),
  };

  return { lines: [...lines, newLine], result: 'added' };
}

export function setLineQuantity(lines: CartLine[], lineId: string, q: number): CartLine[] {
  if (q < LINE_QTY_MIN) {
    return lines.filter((l) => l.lineId !== lineId);
  }
  const otherUnits = lines.reduce((sum, l) => (l.lineId === lineId ? sum : sum + l.quantity), 0);
  const maxAllowed = Math.min(LINE_QTY_MAX, ORDER_UNITS_MAX - otherUnits);
  if (maxAllowed < LINE_QTY_MIN) {
    return lines;
  }
  const nextQty = Math.min(maxAllowed, Math.max(LINE_QTY_MIN, Math.floor(q)));
  return lines.map((l) => (l.lineId === lineId ? { ...l, quantity: nextQty } : l));
}

export function resolveCart(lines: readonly CartLine[], menu: MenuResponse): ResolvedCart {
  const productMap = new Map<number, { product: MenuProductDTO; category: MenuCategoryDTO }>();
  for (const category of menu.categories) {
    for (const product of category.products) {
      productMap.set(product.id, { product, category });
    }
  }

  const resolvedLines: ResolvedCartLine[] = [];
  const pricingInputs: PricingLineInput[] = [];
  const voucherDowngradedLineIds: string[] = [];
  let hasProblems = false;

  for (const line of lines) {
    const entry = productMap.get(line.productId);
    if (!entry) {
      hasProblems = true;
      const pricingInput: PricingLineInput = {
        basePriceAgorot: 0,
        extrasPerUnitAgorot: 0,
        quantity: line.quantity,
        paymentMethod: 'CASH',
      };
      pricingInputs.push(pricingInput);
      resolvedLines.push({
        line,
        productName: 'פריט שהוסר',
        customizationLines: [],
        pricing: OrderPricing.priceLine(pricingInput),
        effectivePaymentMethod: 'CASH',
        canUseVoucher: false,
        problem: 'REMOVED',
        problemText: REMOVED_TEXT,
      });
      continue;
    }

    const { product } = entry;
    const canUseVoucher = product.type === 'SINGLE' && product.acceptsVoucher;
    const effectivePaymentMethod: PaymentMethod =
      line.paymentMethod === 'VOUCHER' && canUseVoucher ? 'VOUCHER' : 'CASH';

    if (line.paymentMethod === 'VOUCHER' && !canUseVoucher) {
      voucherDowngradedLineIds.push(line.lineId);
    }

    let problem: CartLineProblem = null;
    let extrasPerUnitAgorot = 0;
    const customizationLines: string[] = [];

    if (product.type === 'SINGLE') {
      const toppingMap = new Map(product.toppings.map((t) => [t.id, t]));
      const chosenToppings = [];
      for (const tid of line.toppingIds) {
        const topping = toppingMap.get(tid);
        if (!topping) {
          problem = 'UNAVAILABLE';
        } else {
          chosenToppings.push(topping);
          extrasPerUnitAgorot += topping.extraPriceAgorot;
        }
      }
      if (chosenToppings.length > 0) {
        customizationLines.push(chosenToppings.map((t) => t.name).join(' · '));
      }
      if (!product.available && problem === null) {
        problem = 'UNAVAILABLE';
      }
    } else {
      const comboComponents = product.comboComponents ?? [];
      const lineComponents = line.components ?? [];
      const lineCompMap = new Map(lineComponents.map((c) => [c.componentId, c]));

      for (const comp of comboComponents) {
        const sel = lineCompMap.get(comp.id);
        if (comp.kind === 'FIXED') {
          if (!comp.fixedProduct) {
            problem = 'REMOVED';
            continue;
          }
          if (!comp.fixedProduct.available && problem === null) {
            problem = 'UNAVAILABLE';
          }
          const toppingMap = new Map(comp.fixedProduct.toppings.map((t) => [t.id, t]));
          const chosenToppings = [];
          for (const tid of sel?.toppingIds ?? []) {
            const topping = toppingMap.get(tid);
            if (!topping) {
              if (problem === null) problem = 'UNAVAILABLE';
            } else {
              chosenToppings.push(topping);
              extrasPerUnitAgorot += topping.extraPriceAgorot;
            }
          }
          if (chosenToppings.length > 0) {
            customizationLines.push(
              `${comp.fixedProduct.name}: ${chosenToppings.map((t) => t.name).join(', ')}`,
            );
          }
        } else {
          const option = sel?.productId
            ? comp.options.find((o) => o.id === sel.productId)
            : undefined;
          if (!option) {
            problem = 'REMOVED';
          } else {
            if (!option.available && problem === null) {
              problem = 'UNAVAILABLE';
            }
            customizationLines.push(`${comp.slotLabel}: ${option.name}`);
          }
        }
      }

      if (!product.available && problem === null) {
        problem = 'UNAVAILABLE';
      }
    }

    if (problem !== null) {
      hasProblems = true;
    }

    const pricingInput: PricingLineInput = {
      basePriceAgorot: product.priceAgorot,
      extrasPerUnitAgorot,
      quantity: line.quantity,
      paymentMethod: effectivePaymentMethod,
    };
    pricingInputs.push(pricingInput);

    resolvedLines.push({
      line,
      productName: product.name,
      customizationLines,
      pricing: OrderPricing.priceLine(pricingInput),
      effectivePaymentMethod,
      canUseVoucher,
      problem,
      problemText:
        problem === 'REMOVED'
          ? REMOVED_TEXT
          : problem === 'UNAVAILABLE'
            ? UNAVAILABLE_TEXT
            : null,
    });
  }

  return {
    lines: resolvedLines,
    orderPricing: OrderPricing.priceOrder(pricingInputs),
    hasProblems,
    voucherDowngradedLineIds,
  };
}

export function toOrderRequest(lines: readonly CartLine[]): CreateOrderRequest {
  const items: OrderLineRequest[] = lines.map((line) => {
    if (line.components && line.components.length > 0) {
      return {
        productId: line.productId,
        quantity: line.quantity,
        paymentMethod: line.paymentMethod,
        components: line.components.map((c) => ({
          componentId: c.componentId,
          ...(c.productId !== undefined ? { productId: c.productId } : {}),
          ...(c.toppingIds.length > 0 ? { toppingIds: [...c.toppingIds] } : {}),
        })),
      };
    }

    return {
      productId: line.productId,
      quantity: line.quantity,
      paymentMethod: line.paymentMethod,
      ...(line.toppingIds.length > 0 ? { toppingIds: [...line.toppingIds] } : {}),
    };
  });

  return { items };
}

// ---------- External store for React ----------

const EMPTY_LINES: CartLine[] = [];
const memoryStore = new Map<string, CartLine[]>();
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function getCartKey(userId: number): string {
  return `kt_cart_v1:${userId}`;
}

function loadCartLines(key: string): CartLine[] {
  if (memoryStore.has(key)) {
    return memoryStore.get(key)!;
  }
  const stored = readJson<CartLine[]>(key, 'local');
  const valid = Array.isArray(stored) ? stored : EMPTY_LINES;
  memoryStore.set(key, valid);
  return valid;
}

function saveCartLines(key: string, nextLines: CartLine[]): void {
  memoryStore.set(key, nextLines);
  if (nextLines.length === 0) {
    removeStorage(key, 'local');
  } else {
    writeJson(key, nextLines, 'local');
  }
  notifyListeners();
}

function subscribeCart(key: string, callback: () => void): () => void {
  listeners.add(callback);

  const handleStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === key) {
      const stored = readJson<CartLine[]>(key, 'local');
      memoryStore.set(key, Array.isArray(stored) ? stored : EMPTY_LINES);
      callback();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    listeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export function useCart() {
  const user = useSessionUser();
  const key = getCartKey(user.id);

  const subscribe = useCallback((cb: () => void) => subscribeCart(key, cb), [key]);
  const getSnapshot = useCallback(() => loadCartLines(key), [key]);
  const getServerSnapshot = useCallback(() => EMPTY_LINES, []);

  const lines = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const units = useMemo(() => cartUnits(lines), [lines]);

  const add = useCallback(
    (line: Omit<CartLine, 'lineId'>): AddResult => {
      const current = loadCartLines(key);
      const { lines: next, result } = addLine(current, line);
      if (result !== 'limit') {
        saveCartLines(key, next);
      }
      return result;
    },
    [key],
  );

  const setQuantity = useCallback(
    (lineId: string, q: number) => {
      const current = loadCartLines(key);
      saveCartLines(key, setLineQuantity(current, lineId, q));
    },
    [key],
  );

  const setPayment = useCallback(
    (lineId: string, pm: PaymentMethod) => {
      const current = loadCartLines(key);
      const next = current.map((l) => (l.lineId === lineId ? { ...l, paymentMethod: pm } : l));
      saveCartLines(key, next);
    },
    [key],
  );

  const remove = useCallback(
    (lineId: string) => {
      const current = loadCartLines(key);
      saveCartLines(
        key,
        current.filter((l) => l.lineId !== lineId),
      );
    },
    [key],
  );

  const clear = useCallback(() => {
    saveCartLines(key, EMPTY_LINES);
  }, [key]);

  return {
    lines,
    units,
    add,
    setQuantity,
    setPayment,
    remove,
    clear,
  };
}
