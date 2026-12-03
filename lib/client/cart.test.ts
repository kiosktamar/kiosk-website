import { describe, expect, it } from 'vitest';
import {
  addLine,
  cartUnits,
  resolveCart,
  setLineQuantity,
  toOrderRequest,
  type CartLine,
} from './cart';
import type { MenuResponse } from '@/lib/contracts/api';
import { Money } from '@/lib/domain/Money';

function makeMenu(): MenuResponse {
  return {
    categories: [
      {
        id: 1,
        name: 'מנות עיקריות',
        sortOrder: 1,
        allowsToppings: true,
        allowsSauces: true,
        products: [
          {
            id: 10,
            categoryId: 1,
            name: 'המבורגר',
            description: null,
            priceAgorot: 2000,
            type: 'SINGLE',
            acceptsVoucher: true,
            stockStatus: 'IN_STOCK',
            stockCount: null,
            available: true,
            toppings: [
              { id: 101, name: 'בצל מטוגן', kind: 'TOPPING', extraPriceAgorot: 200 },
              { id: 102, name: 'קטשופ', kind: 'SAUCE', extraPriceAgorot: 0 },
            ],
            comboComponents: null,
          },
          {
            id: 11,
            categoryId: 1,
            name: 'שניצל',
            description: null,
            priceAgorot: 2200,
            type: 'SINGLE',
            acceptsVoucher: false,
            stockStatus: 'OUT_OF_STOCK',
            stockCount: null,
            available: false,
            toppings: [],
            comboComponents: null,
          },
        ],
      },
      {
        id: 2,
        name: 'עסקיות',
        sortOrder: 2,
        allowsToppings: false,
        allowsSauces: false,
        products: [
          {
            id: 20,
            categoryId: 2,
            name: 'עסקית המבורגר',
            description: null,
            priceAgorot: 2800,
            type: 'COMBO',
            acceptsVoucher: false,
            stockStatus: 'IN_STOCK',
            stockCount: null,
            available: true,
            toppings: [],
            comboComponents: [
              {
                id: 201,
                slotLabel: 'מנה עיקרית',
                sortOrder: 1,
                kind: 'FIXED',
                fixedProduct: {
                  id: 10,
                  name: 'המבורגר',
                  available: true,
                  toppings: [
                    { id: 101, name: 'בצל מטוגן', kind: 'TOPPING', extraPriceAgorot: 200 },
                    { id: 102, name: 'קטשופ', kind: 'SAUCE', extraPriceAgorot: 0 },
                  ],
                },
                choiceCategoryId: null,
                options: [],
              },
              {
                id: 202,
                slotLabel: 'שתייה',
                sortOrder: 2,
                kind: 'CHOICE',
                fixedProduct: null,
                choiceCategoryId: 3,
                options: [
                  { id: 30, name: 'קולה', available: true },
                  { id: 31, name: 'ספרייט', available: false },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

describe('cart pure functions', () => {
  it('addLine merges identical lines and stops at 5', () => {
    const first = addLine([], {
      productId: 10,
      quantity: 3,
      paymentMethod: 'CASH',
      toppingIds: [102, 101],
    });
    expect(first.result).toBe('added');
    expect(first.lines).toHaveLength(1);
    expect(first.lines[0].toppingIds).toEqual([101, 102]);

    const second = addLine(first.lines, {
      productId: 10,
      quantity: 4,
      paymentMethod: 'CASH',
      toppingIds: [101, 102],
    });
    expect(second.result).toBe('merged');
    expect(second.lines).toHaveLength(1);
    expect(second.lines[0].quantity).toBe(5);

    const third = addLine(second.lines, {
      productId: 10,
      quantity: 1,
      paymentMethod: 'VOUCHER',
      toppingIds: [101, 102],
    });
    expect(third.result).toBe('added');
    expect(third.lines).toHaveLength(2);
  });

  it('addLine returns limit when exceeding 10 units without modifying cart', () => {
    const first = addLine([], {
      productId: 10,
      quantity: 5,
      paymentMethod: 'CASH',
      toppingIds: [],
    });
    const second = addLine(first.lines, {
      productId: 10,
      quantity: 4,
      paymentMethod: 'VOUCHER',
      toppingIds: [],
    });
    expect(cartUnits(second.lines)).toBe(9);

    const over = addLine(second.lines, {
      productId: 10,
      quantity: 2,
      paymentMethod: 'CASH',
      toppingIds: [101],
    });
    expect(over.result).toBe('limit');
    expect(over.lines).toBe(second.lines);
    expect(cartUnits(over.lines)).toBe(9);
  });

  it('setLineQuantity clamps to 1..5 and respects 10-unit total cap', () => {
    const lines: CartLine[] = [
      { lineId: 'a', productId: 10, quantity: 5, paymentMethod: 'CASH', toppingIds: [] },
      { lineId: 'b', productId: 10, quantity: 3, paymentMethod: 'VOUCHER', toppingIds: [] },
    ];
    const updated = setLineQuantity(lines, 'b', 5);
    expect(updated.find((l) => l.lineId === 'b')?.quantity).toBe(5);

    const capped: CartLine[] = [
      { lineId: 'a', productId: 10, quantity: 5, paymentMethod: 'CASH', toppingIds: [] },
      { lineId: 'b', productId: 10, quantity: 4, paymentMethod: 'VOUCHER', toppingIds: [] },
      { lineId: 'c', productId: 10, quantity: 1, paymentMethod: 'CASH', toppingIds: [101] },
    ];
    const afterCapped = setLineQuantity(capped, 'c', 3);
    expect(afterCapped.find((l) => l.lineId === 'c')?.quantity).toBe(1);
  });

  it('resolveCart detects REMOVED, UNAVAILABLE, missing topping, and voucher downgrade', () => {
    const menu = makeMenu();
    const lines: CartLine[] = [
      { lineId: 'removed', productId: 999, quantity: 1, paymentMethod: 'CASH', toppingIds: [] },
      { lineId: 'unavail', productId: 11, quantity: 1, paymentMethod: 'VOUCHER', toppingIds: [] },
      { lineId: 'badTop', productId: 10, quantity: 1, paymentMethod: 'CASH', toppingIds: [777] },
      {
        lineId: 'badComboOpt',
        productId: 20,
        quantity: 1,
        paymentMethod: 'CASH',
        toppingIds: [],
        components: [
          { componentId: 201, toppingIds: [] },
          { componentId: 202, productId: 31, toppingIds: [] },
        ],
      },
    ];

    const res = resolveCart(lines, menu);
    expect(res.hasProblems).toBe(true);
    expect(res.lines[0].problem).toBe('REMOVED');
    expect(res.lines[1].problem).toBe('UNAVAILABLE');
    expect(res.lines[1].effectivePaymentMethod).toBe('CASH');
    expect(res.voucherDowngradedLineIds).toEqual(['unavail']);
    expect(res.lines[2].problem).toBe('UNAVAILABLE');
    expect(res.lines[3].problem).toBe('UNAVAILABLE');
  });

  it('resolveCart matches OrderPricing for 2 voucher hamburgers with fried onion', () => {
    const menu = makeMenu();
    const lines: CartLine[] = [
      {
        lineId: 'l1',
        productId: 10,
        quantity: 2,
        paymentMethod: 'VOUCHER',
        toppingIds: [101],
      },
    ];
    const res = resolveCart(lines, menu);
    expect(res.hasProblems).toBe(false);
    expect(res.orderPricing.voucherCount).toBe(2);
    expect(res.orderPricing.cashDueAgorot).toBe(400);
    expect(
      Money.paymentSummary(res.orderPricing.voucherCount, res.orderPricing.cashDueAgorot, {
        cashSuffix: true,
      }),
    ).toBe('2 שוברים + ₪4 במזומן');
  });

  it('toOrderRequest preserves order, omits lineId, and omits line-level toppingIds for combos', () => {
    const lines: CartLine[] = [
      {
        lineId: 'l1',
        productId: 10,
        quantity: 2,
        paymentMethod: 'VOUCHER',
        toppingIds: [101],
      },
      {
        lineId: 'l2',
        productId: 20,
        quantity: 1,
        paymentMethod: 'CASH',
        toppingIds: [],
        components: [
          { componentId: 201, toppingIds: [101, 102] },
          { componentId: 202, productId: 30, toppingIds: [] },
        ],
      },
    ];

    const req = toOrderRequest(lines);
    expect(req.items).toHaveLength(2);
    expect(req.items[0]).toEqual({
      productId: 10,
      quantity: 2,
      paymentMethod: 'VOUCHER',
      toppingIds: [101],
    });
    expect('lineId' in req.items[0]).toBe(false);
    expect(req.items[1]).toEqual({
      productId: 20,
      quantity: 1,
      paymentMethod: 'CASH',
      components: [
        { componentId: 201, toppingIds: [101, 102] },
        { componentId: 202, productId: 30 },
      ],
    });
    expect('toppingIds' in req.items[1]).toBe(false);
  });
});
