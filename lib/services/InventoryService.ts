// lib/services/InventoryService.ts — product, combo, topping and student menu management.

import { Prisma } from '@/lib/db';
import { CategoryRepository, ProductRepository, ToppingRepository } from '@/lib/dal';
import { AppError } from '@/lib/errors/AppError';
import { Errors } from '@/lib/errors/errors';
import { BaseService } from './BaseService';
import {
  isSingleAvailable,
  isComboAvailable,
  allowedToppingKinds,
  type ComboComponentLike,
} from './availability';
import type {
  AdminCategoryDTO,
  AdminProductDTO,
  AdminProductsResponse,
  AdminToppingDTO,
  CreateProductRequest,
  CreateToppingRequest,
  MenuCategoryDTO,
  MenuProductDTO,
  MenuResponse,
  MenuToppingDTO,
  ProductType,
  SetComboComponentsRequest,
  StockStatus,
  ToppingKind,
  UpdateProductRequest,
  UpdateToppingRequest,
} from '@/lib/contracts/api';

export class InventoryService extends BaseService {
  /**
   * Fetches full student menu with computed availability.
   * Runs in fixed number of Prisma queries without N+1.
   */
  async getMenu(): Promise<MenuResponse> {
    const categories = await this.db.categories.findMany({
      where: { is_archived: false },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      include: {
        products: {
          where: { is_archived: false },
          orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
          include: {
            toppings: {
              where: { topping: { is_available: true } },
              include: { topping: true },
            },
            combo_components: {
              orderBy: { sort_order: 'asc' },
              include: {
                fixed_product: {
                  include: {
                    category: true,
                    toppings: {
                      where: { topping: { is_available: true } },
                      include: { topping: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    // Group non-archived SINGLE products by categoryId for CHOICE components options
    const singleProductsByCategory = new Map<
      number,
      Array<{
        product_id: number;
        name: string;
        is_archived: boolean;
        stock_status: StockStatus;
        stock_count: number | null;
      }>
    >();

    for (const cat of categories) {
      for (const prod of cat.products) {
        if (prod.product_type === 'SINGLE') {
          const list = singleProductsByCategory.get(prod.category_id) ?? [];
          list.push(prod);
          singleProductsByCategory.set(prod.category_id, list);
        }
      }
    }

    const formatToppings = (
      toppingsList: Array<{ topping: { topping_id: number; name: string; kind: ToppingKind; extra_price_agorot: number; sort_order: number } }>,
      catRules: { allows_toppings: boolean; allows_sauces: boolean },
    ): MenuToppingDTO[] => {
      const allowed = allowedToppingKinds(catRules);
      return toppingsList
        .map((pt) => pt.topping)
        .filter((t) => allowed.includes(t.kind))
        .sort((a, b) => {
          const kindRank = (k: ToppingKind) => (k === 'TOPPING' ? 0 : 1);
          const rankDiff = kindRank(a.kind) - kindRank(b.kind);
          if (rankDiff !== 0) return rankDiff;
          if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
          return a.name.localeCompare(b.name);
        })
        .map((t) => ({
          id: t.topping_id,
          name: t.name,
          kind: t.kind,
          extraPriceAgorot: t.extra_price_agorot,
        }));
    };

    const resultCategories: MenuCategoryDTO[] = categories.map((cat) => {
      const menuProducts: MenuProductDTO[] = [];

      for (const prod of cat.products) {
        if (prod.product_type === 'SINGLE') {
          const available = isSingleAvailable(prod);
          const toppings = formatToppings(prod.toppings, cat);

          menuProducts.push({
            id: prod.product_id,
            categoryId: prod.category_id,
            name: prod.name,
            description: prod.description,
            priceAgorot: prod.price_agorot,
            type: 'SINGLE',
            acceptsVoucher: prod.accepts_voucher,
            stockStatus: prod.stock_status,
            stockCount: prod.stock_status === 'LIMITED' ? prod.stock_count : null,
            available,
            toppings,
            comboComponents: null,
          });
        } else if (prod.product_type === 'COMBO') {
          // Combos without components are in-progress in admin and not displayed on menu
          if (prod.combo_components.length === 0) {
            continue;
          }

          const comboComponentLikes: ComboComponentLike[] = [];
          const comboComponentsDTO = prod.combo_components.map((comp) => {
            if (comp.fixed_product_id !== null) {
              const fixed = comp.fixed_product;
              const fixedProductAvailable = fixed ? !fixed.is_archived && isSingleAvailable(fixed) : false;

              comboComponentLikes.push({
                kind: 'FIXED',
                product: fixed,
              });

              return {
                id: comp.component_id,
                slotLabel: comp.slot_label,
                sortOrder: comp.sort_order,
                kind: 'FIXED' as const,
                fixedProduct: fixed
                  ? {
                      id: fixed.product_id,
                      name: fixed.name,
                      available: fixedProductAvailable,
                      toppings: formatToppings(fixed.toppings, fixed.category),
                    }
                  : null,
                choiceCategoryId: null,
                options: [],
              };
            } else {
              const categoryOptions = singleProductsByCategory.get(comp.choice_category_id!) ?? [];
              comboComponentLikes.push({
                kind: 'CHOICE',
                options: categoryOptions,
              });

              return {
                id: comp.component_id,
                slotLabel: comp.slot_label,
                sortOrder: comp.sort_order,
                kind: 'CHOICE' as const,
                fixedProduct: null,
                choiceCategoryId: comp.choice_category_id,
                options: categoryOptions.map((opt) => ({
                  id: opt.product_id,
                  name: opt.name,
                  available: isSingleAvailable(opt),
                })),
              };
            }
          });

          const available = isComboAvailable(prod, comboComponentLikes);

          menuProducts.push({
            id: prod.product_id,
            categoryId: prod.category_id,
            name: prod.name,
            description: prod.description,
            priceAgorot: prod.price_agorot,
            type: 'COMBO',
            acceptsVoucher: prod.accepts_voucher,
            stockStatus: prod.stock_status,
            stockCount: prod.stock_status === 'LIMITED' ? prod.stock_count : null,
            available,
            toppings: [],
            comboComponents: comboComponentsDTO,
          });
        }
      }

      return {
        id: cat.category_id,
        name: cat.name,
        sortOrder: cat.sort_order,
        allowsToppings: cat.allows_toppings,
        allowsSauces: cat.allows_sauces,
        products: menuProducts,
      };
    });

    return { categories: resultCategories };
  }

  /**
   * Admin view: all non-archived products (including out-of-stock and empty combos)
   * plus all toppings (including unavailable).
   */
  async getAdminProducts(): Promise<AdminProductsResponse> {
    const [categories, toppings] = await Promise.all([
      this.db.categories.findMany({
        where: { is_archived: false },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
        include: {
          products: {
            where: { is_archived: false },
            orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
            include: {
              toppings: {
                orderBy: { topping_id: 'asc' },
              },
              combo_components: {
                orderBy: { sort_order: 'asc' },
              },
            },
          },
        },
      }),
      this.db.toppings.findMany({
        where: { is_archived: false },
        orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      }),
    ]);

    // Toppings sorted by kind (TOPPING first), then sort_order, then name
    const sortedToppings: AdminToppingDTO[] = toppings
      .sort((a, b) => {
        const kindRank = (k: ToppingKind) => (k === 'TOPPING' ? 0 : 1);
        const rankDiff = kindRank(a.kind) - kindRank(b.kind);
        if (rankDiff !== 0) return rankDiff;
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return a.name.localeCompare(b.name);
      })
      .map((t) => this.toAdminToppingDTO(t));

    const adminCategories: AdminCategoryDTO[] = categories.map((cat) => ({
      id: cat.category_id,
      name: cat.name,
      sortOrder: cat.sort_order,
      allowsToppings: cat.allows_toppings,
      allowsSauces: cat.allows_sauces,
      products: cat.products.map((p) => this.toAdminProductDTO(p)),
    }));

    return {
      categories: adminCategories,
      toppings: sortedToppings,
    };
  }

  /**
   * Creates a new product with default values.
   */
  async createProduct(input: CreateProductRequest): Promise<AdminProductDTO> {
    const trimmedName = input.name.trim();
    const productType = input.productType ?? 'SINGLE';
    const description = input.description?.trim() || null;

    try {
      const created = await this.db.$transaction(async (tx) => {
        // Locked, so the category cannot be removed while the product is being added to it
        if (!(await new CategoryRepository(tx).lockActive(input.categoryId))) {
          throw new AppError('NOT_FOUND');
        }

        const maxSort = await tx.products.aggregate({
          where: { category_id: input.categoryId },
          _max: { sort_order: true },
        });
        const sortOrder = (maxSort._max.sort_order ?? 0) + 1;

        return tx.products.create({
          data: {
            category_id: input.categoryId,
            name: trimmedName,
            description,
            price_agorot: input.priceAgorot,
            product_type: productType,
            accepts_voucher: false,
            stock_status: 'IN_STOCK',
            stock_count: null,
            is_archived: false,
            sort_order: sortOrder,
          },
          include: {
            toppings: true,
            combo_components: { orderBy: { sort_order: 'asc' } },
          },
        });
      });

      return this.toAdminProductDTO(created);
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      if (this.isUniqueViolation(err)) {
        throw new AppError('DUPLICATE_NAME');
      }
      throw err;
    }
  }

  /**
   * Updates an existing product in a single transaction.
   */
  async updateProduct(id: number, input: UpdateProductRequest): Promise<AdminProductDTO> {
    try {
      const updated = await this.db.$transaction(async (tx) => {
        const product = await tx.products.findUnique({
          where: { product_id: id },
        });

        if (!product || product.is_archived) {
          throw new AppError('NOT_FOUND');
        }

        if (input.acceptsVoucher === true && product.product_type === 'COMBO') {
          throw new AppError('VOUCHER_NOT_ALLOWED');
        }

        if (input.stockStatus === 'LIMITED') {
          if (product.product_type === 'COMBO') {
            throw new AppError('INVALID_STOCK_UPDATE');
          }
          if (input.stockCount === undefined || input.stockCount === null) {
            throw new AppError('INVALID_STOCK_UPDATE');
          }
        } else if (input.stockStatus === 'IN_STOCK' || input.stockStatus === 'OUT_OF_STOCK') {
          if (input.stockCount !== undefined && input.stockCount !== null) {
            throw new AppError('INVALID_STOCK_UPDATE');
          }
        } else if (input.stockCount !== undefined) {
          if (product.stock_status !== 'LIMITED') {
            throw new AppError('INVALID_STOCK_UPDATE');
          }
        }

        const data: Prisma.ProductsUpdateInput = {};
        if (input.name !== undefined) data.name = input.name;
        if (input.description !== undefined) data.description = input.description || null;
        if (input.priceAgorot !== undefined) data.price_agorot = input.priceAgorot;
        if (input.acceptsVoucher !== undefined) data.accepts_voucher = input.acceptsVoucher;

        if (input.stockStatus) {
          data.stock_status = input.stockStatus;
          data.stock_count = input.stockStatus === 'LIMITED' ? input.stockCount : null;
        } else if (input.stockCount !== undefined) {
          data.stock_count = input.stockCount;
        }

        return tx.products.update({
          where: { product_id: id },
          data,
          include: {
            toppings: true,
            combo_components: { orderBy: { sort_order: 'asc' } },
          },
        });
      });

      return this.toAdminProductDTO(updated);
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      if (this.isUniqueViolation(err)) {
        throw new AppError('DUPLICATE_NAME');
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        throw new AppError('INVALID_STOCK_UPDATE');
      }
      throw err;
    }
  }

  /**
   * Removes a product from the system. Refused while an existing combo contains it,
   * because the combo could no longer be ordered.
   */
  async deleteProduct(id: number): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const products = new ProductRepository(tx);
      if (!(await products.lockActive(id))) throw new AppError('NOT_FOUND');

      const slot = await tx.comboComponents.findFirst({
        where: { fixed_product_id: id, combo: { is_archived: false } },
        include: { combo: true },
      });
      if (slot) throw Errors.usedInCombo(slot.combo.name);

      // The product's own slots and toppings, and slots of combos that were already removed
      await tx.comboComponents.deleteMany({
        where: { OR: [{ combo_id: id }, { fixed_product_id: id }] },
      });
      await tx.productToppings.deleteMany({ where: { product_id: id } });
      await products.remove(id);
    });
  }

  /**
   * Assigns toppings to a SINGLE product.
   */
  async setProductToppings(id: number, toppingIds: number[]): Promise<AdminProductDTO> {
    const updated = await this.db.$transaction(async (tx) => {
      const product = await tx.products.findUnique({
        where: { product_id: id },
        include: { category: true },
      });

      if (!product || product.is_archived) {
        throw new AppError('NOT_FOUND');
      }

      if (product.product_type === 'COMBO') {
        throw new AppError('INVALID_TOPPING_ASSIGNMENT');
      }

      if (toppingIds.length > 0) {
        const toppings = await tx.toppings.findMany({
          where: { topping_id: { in: toppingIds }, is_archived: false },
        });

        if (toppings.length !== toppingIds.length) {
          throw new AppError('INVALID_TOPPING_ASSIGNMENT');
        }

        for (const t of toppings) {
          if (t.kind === 'TOPPING' && !product.category.allows_toppings) {
            throw new AppError('INVALID_TOPPING_ASSIGNMENT');
          }
          if (t.kind === 'SAUCE' && !product.category.allows_sauces) {
            throw new AppError('INVALID_TOPPING_ASSIGNMENT');
          }
        }
      }

      await tx.productToppings.deleteMany({ where: { product_id: id } });
      if (toppingIds.length > 0) {
        await tx.productToppings.createMany({
          data: toppingIds.map((tid) => ({ product_id: id, topping_id: tid })),
        });
      }

      return tx.products.findUniqueOrThrow({
        where: { product_id: id },
        include: {
          toppings: true,
          combo_components: { orderBy: { sort_order: 'asc' } },
        },
      });
    });

    return this.toAdminProductDTO(updated);
  }

  /**
   * Sets components for a COMBO product.
   */
  async setComboComponents(
    id: number,
    input: SetComboComponentsRequest,
  ): Promise<AdminProductDTO> {
    const updated = await this.db.$transaction(async (tx) => {
      const product = await tx.products.findUnique({
        where: { product_id: id },
      });

      if (!product || product.is_archived) {
        throw new AppError('NOT_FOUND');
      }

      if (product.product_type !== 'COMBO') {
        throw new AppError('INVALID_COMBO');
      }

      const fixedIds = input.components
        .map((c) => c.fixedProductId)
        .filter((fid): fid is number => fid !== null);
      const choiceCatIds = input.components
        .map((c) => c.choiceCategoryId)
        .filter((cid): cid is number => cid !== null);

      const [fixedProducts, choiceCategories] = await Promise.all([
        fixedIds.length > 0
          ? tx.products.findMany({ where: { product_id: { in: fixedIds } } })
          : Promise.resolve([]),
        choiceCatIds.length > 0
          ? tx.categories.findMany({ where: { category_id: { in: choiceCatIds }, is_archived: false } })
          : Promise.resolve([]),
      ]);

      const fixedMap = new Map(fixedProducts.map((p) => [p.product_id, p]));
      const catSet = new Set(choiceCategories.map((c) => c.category_id));

      for (const c of input.components) {
        if (c.fixedProductId !== null) {
          const fixed = fixedMap.get(c.fixedProductId);
          if (!fixed || fixed.is_archived || fixed.product_type !== 'SINGLE') {
            throw new AppError('INVALID_COMBO');
          }
        } else if (c.choiceCategoryId !== null) {
          if (c.choiceCategoryId === product.category_id || !catSet.has(c.choiceCategoryId)) {
            throw new AppError('INVALID_COMBO');
          }
        } else {
          throw new AppError('INVALID_COMBO');
        }
      }

      await tx.comboComponents.deleteMany({ where: { combo_id: id } });
      await tx.comboComponents.createMany({
        data: input.components.map((c, i) => ({
          combo_id: id,
          slot_label: c.slotLabel.trim(),
          sort_order: i + 1,
          fixed_product_id: c.fixedProductId,
          choice_category_id: c.choiceCategoryId,
        })),
      });

      return tx.products.findUniqueOrThrow({
        where: { product_id: id },
        include: {
          toppings: true,
          combo_components: { orderBy: { sort_order: 'asc' } },
        },
      });
    });

    return this.toAdminProductDTO(updated);
  }

  /**
   * Creates a new topping with next sortOrder within kind.
   */
  async createTopping(input: CreateToppingRequest): Promise<AdminToppingDTO> {
    const trimmedName = input.name.trim();

    const maxSort = await this.db.toppings.aggregate({
      where: { kind: input.kind },
      _max: { sort_order: true },
    });
    const sortOrder = (maxSort._max.sort_order ?? 0) + 1;

    try {
      const created = await this.db.toppings.create({
        data: {
          name: trimmedName,
          kind: input.kind,
          extra_price_agorot: input.extraPriceAgorot,
          is_available: true,
          sort_order: sortOrder,
        },
      });

      return this.toAdminToppingDTO(created);
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new AppError('DUPLICATE_NAME');
      }
      throw err;
    }
  }

  /**
   * Updates an existing topping.
   */
  async updateTopping(id: number, input: UpdateToppingRequest): Promise<AdminToppingDTO> {
    const existing = await this.db.toppings.findUnique({
      where: { topping_id: id },
    });

    if (!existing || existing.is_archived) {
      throw new AppError('NOT_FOUND');
    }

    const data: Prisma.ToppingsUpdateInput = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.extraPriceAgorot !== undefined) data.extra_price_agorot = input.extraPriceAgorot;
    if (input.isAvailable !== undefined) data.is_available = input.isAvailable;

    try {
      const updated = await this.db.toppings.update({
        where: { topping_id: id },
        data,
      });

      return this.toAdminToppingDTO(updated);
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new AppError('DUPLICATE_NAME');
      }
      throw err;
    }
  }

  /** Removes a topping from the system and from every product that offers it. */
  async deleteTopping(id: number): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const toppings = new ToppingRepository(tx);
      if (!(await toppings.lockActive(id))) throw new AppError('NOT_FOUND');
      await tx.productToppings.deleteMany({ where: { topping_id: id } });
      await toppings.remove(id);
    });
  }

  private toAdminProductDTO(p: {
    product_id: number;
    category_id: number;
    name: string;
    description: string | null;
    price_agorot: number;
    product_type: ProductType;
    accepts_voucher: boolean;
    stock_status: StockStatus;
    stock_count: number | null;
    sort_order: number;
    toppings: Array<{ topping_id: number }>;
    combo_components: Array<{
      component_id: number;
      slot_label: string;
      sort_order: number;
      fixed_product_id: number | null;
      choice_category_id: number | null;
    }>;
  }): AdminProductDTO {
    return {
      id: p.product_id,
      categoryId: p.category_id,
      name: p.name,
      description: p.description,
      priceAgorot: p.price_agorot,
      type: p.product_type,
      acceptsVoucher: p.accepts_voucher,
      stockStatus: p.stock_status,
      stockCount: p.stock_status === 'LIMITED' ? p.stock_count : null,
      sortOrder: p.sort_order,
      toppingIds: p.product_type === 'SINGLE' ? p.toppings.map((t) => t.topping_id) : [],
      comboComponents:
        p.product_type === 'COMBO'
          ? p.combo_components.map((c) => ({
              id: c.component_id,
              slotLabel: c.slot_label,
              sortOrder: c.sort_order,
              fixedProductId: c.fixed_product_id,
              choiceCategoryId: c.choice_category_id,
            }))
          : [],
    };
  }

  private toAdminToppingDTO(t: {
    topping_id: number;
    name: string;
    kind: ToppingKind;
    extra_price_agorot: number;
    is_available: boolean;
    sort_order: number;
  }): AdminToppingDTO {
    return {
      id: t.topping_id,
      name: t.name,
      kind: t.kind,
      extraPriceAgorot: t.extra_price_agorot,
      isAvailable: t.is_available,
      sortOrder: t.sort_order,
    };
  }
}

