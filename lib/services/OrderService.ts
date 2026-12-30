// lib/services/OrderService.ts — order creation, atomic stock deduction, lists, and status lifecycle.

import type { Db } from '@/lib/db';
import { Prisma } from '@/lib/db';
import type {
  AdminOrderDTO,
  AdminOrdersResponse,
  CreateOrderRequest,
  CreateOrderResponse,
  MyOrdersResponse,
  OrderDTO,
  OrderItemDTO,
  OrderStatus,
  ProductType,
  StockStatus,
  ToppingKind,
  UpdateOrderStatusResponse,
} from '@/lib/contracts/api';
import { MY_ORDERS_CLOSED_LIMIT, ORDER_CODE_MAX_ATTEMPTS } from '@/lib/contracts/limits';
import { OrderCode } from '@/lib/domain/OrderCode';
import { OrderPricing, type PricingLineInput } from '@/lib/domain/OrderPricing';
import { OrderStatusMachine } from '@/lib/domain/OrderStatusMachine';
import { AppError } from '@/lib/errors/AppError';
import { Errors } from '@/lib/errors/errors';
import { BaseService } from './BaseService';
import type { KioskService } from './KioskService';
import { allowedToppingKinds, isSingleAvailable } from './availability';

export interface OrderServiceOptions {
  generateCode?: () => string;
  beforeTransaction?: () => Promise<void>;
}

type LoadedTopping = {
  topping_id: number;
  name: string;
  kind: ToppingKind;
  extra_price_agorot: number;
  is_available: boolean;
};

type LoadedProductBase = {
  product_id: number;
  category_id: number;
  name: string;
  price_agorot: number;
  product_type: ProductType;
  accepts_voucher: boolean;
  stock_status: StockStatus;
  stock_count: number | null;
  is_archived: boolean;
  category: {
    category_id: number;
    allows_toppings: boolean;
    allows_sauces: boolean;
  };
  toppings: Array<{ topping_id: number }>;
};

type LoadedComboComponent = {
  component_id: number;
  combo_id: number;
  slot_label: string;
  fixed_product_id: number | null;
  choice_category_id: number | null;
  sort_order: number;
  fixed_product: LoadedProductBase | null;
};

type LoadedProduct = LoadedProductBase & {
  combo_components: LoadedComboComponent[];
};

type DecodedComponent = {
  componentId: number;
  product: LoadedProductBase;
  toppings: LoadedTopping[];
};

type DecodedLine = {
  product: LoadedProduct;
  quantity: number;
  paymentMethod: 'CASH' | 'VOUCHER';
  toppings: LoadedTopping[];
  components: DecodedComponent[];
};

const orderItemsInclude = {
  orderBy: { order_item_id: 'asc' as const },
  include: {
    toppings: {
      orderBy: { topping_id: 'asc' as const },
    },
  },
};

type DbOrderWithItems = {
  order_id: number;
  order_code: string;
  status: OrderStatus;
  total_agorot: number;
  cash_due_agorot: number;
  voucher_count: number;
  created_at: Date;
  ready_at: Date | null;
  closed_at: Date | null;
  items: Array<{
    order_item_id: number;
    parent_item_id: number | null;
    product_id: number;
    product_name: string;
    unit_price_agorot: number;
    quantity: number;
    payment_method: 'CASH' | 'VOUCHER' | null;
    line_total_agorot: number;
    toppings: Array<{
      topping_id: number;
      topping_name: string;
      extra_price_agorot: number;
    }>;
  }>;
};

/**
 * Checks whether a Prisma error is a unique constraint violation specifically on Orders.order_code.
 * Supports both classic Prisma targets and Driver Adapter (@prisma/adapter-neon) metadata.
 */
export function isOrderCodeConflict(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
    return false;
  }

  const meta = err.meta as Record<string, unknown> | undefined;
  if (!meta) return false;

  const target = meta.target;
  if (Array.isArray(target) && target.includes('order_code')) {
    return true;
  }
  if (typeof target === 'string' && target.includes('order_code')) {
    return true;
  }

  const driverErr = meta.driverAdapterError as Record<string, unknown> | undefined;
  const cause = driverErr?.cause as Record<string, unknown> | undefined;
  const constraint = cause?.constraint as Record<string, unknown> | undefined;
  const fields = constraint?.fields;
  if (Array.isArray(fields) && fields.includes('order_code')) {
    return true;
  }
  const constraintName = constraint?.name;
  if (typeof constraintName === 'string' && constraintName.includes('order_code')) {
    return true;
  }

  return typeof err.message === 'string' && err.message.includes('order_code');
}

export class OrderService extends BaseService {
  private readonly generateCode: () => string;
  private readonly beforeTransaction?: () => Promise<void>;

  constructor(
    db: Db,
    private readonly kiosk: KioskService,
    opts?: OrderServiceOptions,
  ) {
    super(db);
    this.generateCode = opts?.generateCode ?? (() => OrderCode.generate());
    this.beforeTransaction = opts?.beforeTransaction;
  }

  async createOrder(
    userId: number,
    req: CreateOrderRequest,
    now: Date = new Date(),
  ): Promise<CreateOrderResponse> {
    // Step A: Verify kiosk is open and load maxOpenOrders
    const { open, maxOpenOrders } = await this.kiosk.getOrderingSettings(now);
    if (!open) {
      throw new AppError('KIOSK_CLOSED');
    }

    // Step B: Batch-load all referenced products and toppings
    const requestedProductIds = new Set<number>();
    const requestedToppingIds = new Set<number>();

    for (const item of req.items) {
      requestedProductIds.add(item.productId);
      for (const tid of item.toppingIds ?? []) {
        requestedToppingIds.add(tid);
      }
      for (const comp of item.components ?? []) {
        if (comp.productId !== undefined) {
          requestedProductIds.add(comp.productId);
        }
        for (const tid of comp.toppingIds ?? []) {
          requestedToppingIds.add(tid);
        }
      }
    }

    const [productsList, toppingsList] = await Promise.all([
      this.db.products.findMany({
        where: { product_id: { in: Array.from(requestedProductIds) } },
        include: {
          category: {
            select: { category_id: true, allows_toppings: true, allows_sauces: true },
          },
          toppings: {
            select: { topping_id: true },
          },
          combo_components: {
            orderBy: { sort_order: 'asc' },
            include: {
              fixed_product: {
                include: {
                  category: {
                    select: { category_id: true, allows_toppings: true, allows_sauces: true },
                  },
                  toppings: {
                    select: { topping_id: true },
                  },
                },
              },
            },
          },
        },
      }),
      requestedToppingIds.size > 0
        ? this.db.toppings.findMany({
            where: { topping_id: { in: Array.from(requestedToppingIds) } },
          })
        : Promise.resolve([]),
    ]);

    const productsMap = new Map<number, LoadedProduct>(
      productsList.map((p) => [p.product_id, p]),
    );
    const toppingsMap = new Map<number, LoadedTopping>(
      toppingsList.map((t) => [t.topping_id, t]),
    );

    // Build occurrence indexes across the entire request for rich ITEM_UNAVAILABLE details
    const productLineOccurrences = new Map<number, Set<number>>();
    const toppingLineOccurrences = new Map<number, Set<number>>();

    const recordProductOccurrence = (pid: number, lineIdx: number) => {
      let set = productLineOccurrences.get(pid);
      if (!set) {
        set = new Set<number>();
        productLineOccurrences.set(pid, set);
      }
      set.add(lineIdx);
    };
    const recordToppingOccurrence = (tid: number, lineIdx: number) => {
      let set = toppingLineOccurrences.get(tid);
      if (!set) {
        set = new Set<number>();
        toppingLineOccurrences.set(tid, set);
      }
      set.add(lineIdx);
    };

    for (let i = 0; i < req.items.length; i++) {
      const item = req.items[i];
      recordProductOccurrence(item.productId, i);
      for (const tid of item.toppingIds ?? []) {
        recordToppingOccurrence(tid, i);
      }
      const prod = productsMap.get(item.productId);
      if (prod && prod.product_type === 'COMBO') {
        const compById = new Map(prod.combo_components.map((c) => [c.component_id, c]));
        for (const sel of item.components ?? []) {
          const comp = compById.get(sel.componentId);
          if (comp?.fixed_product_id !== null && comp?.fixed_product_id !== undefined) {
            recordProductOccurrence(comp.fixed_product_id, i);
          } else if (sel.productId !== undefined) {
            recordProductOccurrence(sel.productId, i);
          }
          for (const tid of sel.toppingIds ?? []) {
            recordToppingOccurrence(tid, i);
          }
        }
      }
    }

    const getProductLineIndexes = (pid: number): number[] =>
      Array.from(productLineOccurrences.get(pid) ?? []).sort((a, b) => a - b);

    const getToppingLineIndexes = (tid: number): number[] =>
      Array.from(toppingLineOccurrences.get(tid) ?? []).sort((a, b) => a - b);

    const validateAndResolveToppings = (
      targetProduct: LoadedProductBase,
      toppingIds: number[],
    ): LoadedTopping[] => {
      const associated = new Set(targetProduct.toppings.map((pt) => pt.topping_id));
      const allowedKinds = new Set(allowedToppingKinds(targetProduct.category));
      const resolved: LoadedTopping[] = [];

      // Check 5: all toppings must exist, be associated with the product, and be allowed by category
      for (const tid of toppingIds) {
        const topping = toppingsMap.get(tid);
        if (!topping || !associated.has(tid) || !allowedKinds.has(topping.kind)) {
          throw new AppError('INVALID_ORDER');
        }
        resolved.push(topping);
      }

      // Check 6: all toppings must be available
      for (const topping of resolved) {
        if (!topping.is_available) {
          throw Errors.itemUnavailable(
            topping.name,
            [],
            getToppingLineIndexes(topping.topping_id),
          );
        }
      }

      return resolved;
    };

    // Step C: Validate each line in order (0..items.length - 1)
    const decodedLines: DecodedLine[] = [];

    for (let i = 0; i < req.items.length; i++) {
      const item = req.items[i];
      const product = productsMap.get(item.productId);

      // 1. Product exists
      if (!product) {
        throw new AppError('INVALID_ORDER');
      }

      // 2. Product archived
      if (product.is_archived) {
        throw Errors.itemUnavailable(
          product.name,
          [product.product_id],
          getProductLineIndexes(product.product_id),
        );
      }

      if (product.product_type === 'SINGLE') {
        // 3. No components on SINGLE
        if (item.components && item.components.length > 0) {
          throw new AppError('INVALID_ORDER');
        }

        // 4. VOUCHER check
        if (item.paymentMethod === 'VOUCHER' && !product.accepts_voucher) {
          throw Errors.voucherNotAllowed([i]);
        }

        // 5 & 6. Toppings checks
        const resolvedToppings = validateAndResolveToppings(product, item.toppingIds ?? []);

        // 7. Single availability
        if (!isSingleAvailable(product)) {
          throw Errors.itemUnavailable(
            product.name,
            [product.product_id],
            getProductLineIndexes(product.product_id),
          );
        }

        decodedLines.push({
          product,
          quantity: item.quantity,
          paymentMethod: item.paymentMethod,
          toppings: resolvedToppings,
          components: [],
        });
      } else {
        // COMBO
        // 8. No top-level toppings on COMBO
        if (item.toppingIds && item.toppingIds.length > 0) {
          throw new AppError('INVALID_ORDER');
        }

        // 9. VOUCHER not allowed on COMBO
        if (item.paymentMethod === 'VOUCHER') {
          throw Errors.voucherNotAllowed([i]);
        }

        // 10. Combo has components and is not OUT_OF_STOCK (or non-IN_STOCK)
        if (product.combo_components.length === 0 || product.stock_status !== 'IN_STOCK') {
          throw Errors.itemUnavailable(
            product.name,
            [product.product_id],
            getProductLineIndexes(product.product_id),
          );
        }

        // 11. Exact componentId set match
        const sentComponents = item.components ?? [];
        const selectionByCompId = new Map<
          number,
          { componentId: number; productId?: number; toppingIds?: number[] }
        >();
        for (const sel of sentComponents) {
          if (selectionByCompId.has(sel.componentId)) {
            throw new AppError('INVALID_ORDER');
          }
          selectionByCompId.set(sel.componentId, sel);
        }

        if (selectionByCompId.size !== product.combo_components.length) {
          throw new AppError('INVALID_ORDER');
        }
        for (const comp of product.combo_components) {
          if (!selectionByCompId.has(comp.component_id)) {
            throw new AppError('INVALID_ORDER');
          }
        }

        const decodedComponents: DecodedComponent[] = [];

        for (const comp of product.combo_components) {
          const sel = selectionByCompId.get(comp.component_id)!;

          if (comp.fixed_product_id !== null) {
            // 12. FIXED: productId if sent must equal fixed_product_id
            if (sel.productId !== undefined && sel.productId !== comp.fixed_product_id) {
              throw new AppError('INVALID_ORDER');
            }

            const fixed = comp.fixed_product;
            // 13. FIXED: isSingleAvailable(fixedProduct)
            if (!fixed || !isSingleAvailable(fixed)) {
              throw Errors.itemUnavailable(
                fixed?.name ?? product.name,
                [comp.fixed_product_id],
                getProductLineIndexes(comp.fixed_product_id),
              );
            }

            // 14. FIXED: toppings per checks 5 & 6
            const compToppings = validateAndResolveToppings(fixed, sel.toppingIds ?? []);

            decodedComponents.push({
              componentId: comp.component_id,
              product: fixed,
              toppings: compToppings,
            });
          } else {
            // CHOICE
            // 15. CHOICE: productId required, exists, SINGLE, in choice_category_id
            if (sel.productId === undefined) {
              throw new AppError('INVALID_ORDER');
            }
            const chosen = productsMap.get(sel.productId);
            if (
              !chosen ||
              chosen.product_type !== 'SINGLE' ||
              chosen.category_id !== comp.choice_category_id
            ) {
              throw new AppError('INVALID_ORDER');
            }

            // 16. CHOICE: no toppings allowed
            if (sel.toppingIds && sel.toppingIds.length > 0) {
              throw new AppError('INVALID_ORDER');
            }

            // 17. CHOICE: isSingleAvailable(chosen)
            if (!isSingleAvailable(chosen)) {
              throw Errors.itemUnavailable(
                chosen.name,
                [chosen.product_id],
                getProductLineIndexes(chosen.product_id),
              );
            }

            decodedComponents.push({
              componentId: comp.component_id,
              product: chosen,
              toppings: [],
            });
          }
        }

        decodedLines.push({
          product,
          quantity: item.quantity,
          paymentMethod: item.paymentMethod,
          toppings: [],
          components: decodedComponents,
        });
      }
    }

    // Step D: Server-side pricing via OrderPricing
    const pricingInputs: PricingLineInput[] = decodedLines.map((line) => {
      const extrasPerUnitAgorot =
        line.product.product_type === 'SINGLE'
          ? line.toppings.reduce((sum, t) => sum + t.extra_price_agorot, 0)
          : line.components.reduce(
              (sum, comp) =>
                sum + comp.toppings.reduce((tSum, t) => tSum + t.extra_price_agorot, 0),
              0,
            );

      return {
        basePriceAgorot: line.product.price_agorot,
        extrasPerUnitAgorot,
        quantity: line.quantity,
        paymentMethod: line.paymentMethod,
      };
    });

    const pricing = OrderPricing.priceOrder(pricingInputs);

    // Step E: Stock requirements per product_id
    const neededByProduct = new Map<number, { qty: number; lineIndexes: Set<number> }>();
    const addStockNeed = (pid: number, qty: number, lineIdx: number) => {
      let entry = neededByProduct.get(pid);
      if (!entry) {
        entry = { qty: 0, lineIndexes: new Set<number>() };
        neededByProduct.set(pid, entry);
      }
      entry.qty += qty;
      entry.lineIndexes.add(lineIdx);
    };

    for (let i = 0; i < decodedLines.length; i++) {
      const line = decodedLines[i];
      if (line.product.product_type === 'SINGLE') {
        addStockNeed(line.product.product_id, line.quantity, i);
      } else {
        for (const comp of line.components) {
          addStockNeed(comp.product.product_id, line.quantity, i);
        }
      }
    }

    const requiredProductIds = Array.from(neededByProduct.keys()).sort((a, b) => a - b);

    // Optional test hook before opening transaction
    if (this.beforeTransaction) {
      await this.beforeTransaction();
    }

    // Steps F & G: Interactive transaction with retry on order_code collision
    for (let attempt = 1; attempt <= ORDER_CODE_MAX_ATTEMPTS; attempt++) {
      const orderCode = this.generateCode();

      try {
        const orderDto = await this.db.$transaction(
          async (tx) => {
            // 1. Lock user row to serialize concurrent orders by the same student.
            // $queryRaw is a tagged template: ${userId} is sent as parameter $1, not joined into the SQL text.
            await tx.$queryRaw`SELECT user_id FROM "Users" WHERE user_id = ${userId} FOR UPDATE`;

            // 2. Enforce open orders limit
            const openCount = await tx.orders.count({
              where: {
                user_id: userId,
                status: { in: ['PENDING', 'READY'] },
              },
            });
            if (openCount >= maxOpenOrders) {
              throw Errors.tooManyOpenOrders(maxOpenOrders);
            }

            // 3. Lock all required products in ascending product_id order (deadlock-free)
            const lockedProducts =
              requiredProductIds.length > 0
                ? await tx.$queryRaw<
                    Array<{
                      product_id: number;
                      name: string;
                      stock_status: StockStatus;
                      stock_count: number | null;
                      is_archived: boolean;
                    }>
                  >`
                    SELECT product_id, name, stock_status, stock_count, is_archived
                    FROM "Products"
                    WHERE product_id IN (${Prisma.join(requiredProductIds)})
                    ORDER BY product_id
                    FOR UPDATE
                  `
                : [];

            const lockedMap = new Map(lockedProducts.map((p) => [p.product_id, p]));

            for (const pid of requiredProductIds) {
              const need = neededByProduct.get(pid)!;
              const lineIdxs = Array.from(need.lineIndexes).sort((a, b) => a - b);
              const locked = lockedMap.get(pid);

              if (!locked || locked.is_archived || locked.stock_status === 'OUT_OF_STOCK') {
                const fallbackName = productsMap.get(pid)?.name ?? '';
                throw Errors.itemUnavailable(locked?.name ?? fallbackName, [pid], lineIdxs);
              }
            }

            // 4. Atomic conditional decrement for LIMITED products
            for (const pid of requiredProductIds) {
              const need = neededByProduct.get(pid)!;
              const lineIdxs = Array.from(need.lineIndexes).sort((a, b) => a - b);
              const locked = lockedMap.get(pid)!;

              if (locked.stock_status === 'LIMITED') {
                const res = await tx.products.updateMany({
                  where: {
                    product_id: pid,
                    stock_status: 'LIMITED',
                    stock_count: { gte: need.qty },
                  },
                  data: {
                    stock_count: { decrement: need.qty },
                  },
                });
                if (res.count === 0) {
                  throw Errors.itemUnavailable(locked.name, [pid], lineIdxs);
                }
              }
            }

            // 5. Create Order
            const createdOrder = await tx.orders.create({
              data: {
                order_code: orderCode,
                user_id: userId,
                status: 'PENDING',
                total_agorot: pricing.totalAgorot,
                cash_due_agorot: pricing.cashDueAgorot,
                voucher_count: pricing.voucherCount,
                created_at: now,
              },
            });

            // 6. Create OrderItems & OrderItemToppings in request order
            for (let i = 0; i < decodedLines.length; i++) {
              const line = decodedLines[i];
              const linePricing = pricing.lines[i];

              const parentItem = await tx.orderItems.create({
                data: {
                  order_id: createdOrder.order_id,
                  parent_item_id: null,
                  product_id: line.product.product_id,
                  product_name: line.product.name,
                  unit_price_agorot: line.product.price_agorot,
                  quantity: line.quantity,
                  payment_method: line.paymentMethod,
                  line_total_agorot: linePricing.lineTotalAgorot,
                },
              });

              if (line.toppings.length > 0) {
                await tx.orderItemToppings.createMany({
                  data: line.toppings.map((t) => ({
                    order_item_id: parentItem.order_item_id,
                    topping_id: t.topping_id,
                    topping_name: t.name,
                    extra_price_agorot: t.extra_price_agorot,
                  })),
                });
              }

              for (const comp of line.components) {
                const childItem = await tx.orderItems.create({
                  data: {
                    order_id: createdOrder.order_id,
                    parent_item_id: parentItem.order_item_id,
                    product_id: comp.product.product_id,
                    product_name: comp.product.name,
                    unit_price_agorot: 0,
                    quantity: line.quantity,
                    payment_method: null,
                    line_total_agorot: 0,
                  },
                });

                if (comp.toppings.length > 0) {
                  await tx.orderItemToppings.createMany({
                    data: comp.toppings.map((t) => ({
                      order_item_id: childItem.order_item_id,
                      topping_id: t.topping_id,
                      topping_name: t.name,
                      extra_price_agorot: t.extra_price_agorot,
                    })),
                  });
                }
              }
            }

            // 7. Read back full order from tx and convert to OrderDTO
            const fullOrder = await tx.orders.findUniqueOrThrow({
              where: { order_id: createdOrder.order_id },
              include: {
                items: orderItemsInclude,
              },
            });

            return this.toOrderDTO(fullOrder);
          },
          { maxWait: 5000, timeout: 15000 },
        );

        return { order: orderDto };
      } catch (err) {
        if (err instanceof AppError) {
          throw err;
        }
        if (isOrderCodeConflict(err)) {
          if (attempt < ORDER_CODE_MAX_ATTEMPTS) {
            continue;
          }
          throw new Error('Failed to generate unique order code after maximum attempts');
        }
        throw err;
      }
    }

    throw new Error('Failed to generate unique order code after maximum attempts');
  }

  /**
   * Fetches open and recent closed orders for a single student.
   */
  async getMyOrders(userId: number): Promise<MyOrdersResponse> {
    const [openOrders, recentClosedOrders] = await Promise.all([
      this.db.orders.findMany({
        where: {
          user_id: userId,
          status: { in: ['PENDING', 'READY'] },
        },
        orderBy: { created_at: 'desc' },
        include: { items: orderItemsInclude },
      }),
      this.db.orders.findMany({
        where: {
          user_id: userId,
          status: { in: ['PAID', 'CANCELED'] },
        },
        orderBy: { closed_at: 'desc' },
        take: MY_ORDERS_CLOSED_LIMIT,
        include: { items: orderItemsInclude },
      }),
    ]);

    return {
      open: openOrders.map((o) => this.toOrderDTO(o)),
      recentClosed: recentClosedOrders.map((o) => this.toOrderDTO(o)),
    };
  }

  /**
   * Fetches all open orders (PENDING or READY) for admin kitchen view, oldest first.
   */
  async getOpenOrders(): Promise<AdminOrdersResponse> {
    const orders = await this.db.orders.findMany({
      where: {
        status: { in: ['PENDING', 'READY'] },
      },
      orderBy: { created_at: 'asc' },
      include: {
        user: {
          select: { user_id: true, full_name: true },
        },
        items: orderItemsInclude,
      },
    });

    return {
      orders: orders.map((o) => this.toAdminOrderDTO(o)),
    };
  }

  /**
   * Atomically transitions an order's status and restores LIMITED stock on cancellation.
   */
  async updateStatus(
    orderId: number,
    to: 'READY' | 'PAID' | 'CANCELED',
    now: Date = new Date(),
  ): Promise<UpdateOrderStatusResponse> {
    const required = OrderStatusMachine.requiredCurrent(to);

    const data: Prisma.OrdersUpdateManyMutationInput =
      to === 'READY'
        ? { status: 'READY', ready_at: now }
        : to === 'PAID'
          ? { status: 'PAID', closed_at: now }
          : { status: 'CANCELED', closed_at: now };

    const adminOrder = await this.db.$transaction(async (tx) => {
      const result = await tx.orders.updateMany({
        where: {
          order_id: orderId,
          status: { in: required },
        },
        data,
      });

      if (result.count === 0) {
        const existing = await tx.orders.findUnique({
          where: { order_id: orderId },
          select: { order_id: true },
        });
        if (!existing) {
          throw new AppError('NOT_FOUND');
        }
        throw new AppError('ORDER_ALREADY_UPDATED');
      }

      if (to === 'CANCELED') {
        const items = await tx.orderItems.findMany({
          where: { order_id: orderId },
          select: { product_id: true, quantity: true },
        });

        const restoreByProduct = new Map<number, number>();
        for (const item of items) {
          restoreByProduct.set(
            item.product_id,
            (restoreByProduct.get(item.product_id) ?? 0) + item.quantity,
          );
        }

        const productIds = Array.from(restoreByProduct.keys()).sort((a, b) => a - b);
        for (const pid of productIds) {
          const qty = restoreByProduct.get(pid)!;
          await tx.products.updateMany({
            where: { product_id: pid, stock_status: 'LIMITED' },
            data: { stock_count: { increment: qty } },
          });
        }
      }

      const full = await tx.orders.findUniqueOrThrow({
        where: { order_id: orderId },
        include: {
          user: {
            select: { user_id: true, full_name: true },
          },
          items: orderItemsInclude,
        },
      });

      return this.toAdminOrderDTO(full);
    });

    return { order: adminOrder };
  }

  private toOrderDTO(order: DbOrderWithItems): OrderDTO {
    const childrenByParent = new Map<number, OrderItemDTO[]>();
    const topLevelItems: OrderItemDTO[] = [];

    const mapItem = (item: DbOrderWithItems['items'][number]): OrderItemDTO => ({
      id: item.order_item_id,
      productId: item.product_id,
      productName: item.product_name,
      unitPriceAgorot: item.unit_price_agorot,
      quantity: item.quantity,
      paymentMethod: item.payment_method,
      lineTotalAgorot: item.line_total_agorot,
      toppings: item.toppings.map((t) => ({
        toppingId: t.topping_id,
        name: t.topping_name,
        extraPriceAgorot: t.extra_price_agorot,
      })),
      components: [],
    });

    for (const item of order.items) {
      if (item.parent_item_id !== null) {
        const dto = mapItem(item);
        const list = childrenByParent.get(item.parent_item_id) ?? [];
        list.push(dto);
        childrenByParent.set(item.parent_item_id, list);
      }
    }

    for (const item of order.items) {
      if (item.parent_item_id === null) {
        const dto = mapItem(item);
        dto.components = childrenByParent.get(item.order_item_id) ?? [];
        topLevelItems.push(dto);
      }
    }

    return {
      id: order.order_id,
      code: order.order_code,
      status: order.status,
      totalAgorot: order.total_agorot,
      cashDueAgorot: order.cash_due_agorot,
      voucherCount: order.voucher_count,
      createdAt: order.created_at.toISOString(),
      readyAt: order.ready_at ? order.ready_at.toISOString() : null,
      closedAt: order.closed_at ? order.closed_at.toISOString() : null,
      items: topLevelItems,
    };
  }

  private toAdminOrderDTO(
    order: DbOrderWithItems & { user: { user_id: number; full_name: string } },
  ): AdminOrderDTO {
    return {
      ...this.toOrderDTO(order),
      student: {
        id: order.user.user_id,
        fullName: order.user.full_name,
      },
    };
  }
}
