// lib/services/CategoryService.ts — menu category management, on top of CategoryRepository.

import type {
  AdminCategoryInfoDTO,
  CreateCategoryRequest,
  UpdateCategoryRequest,
} from '@/lib/contracts/api';
import { CategoryRepository, type CategoryRow } from '@/lib/dal';
import type { Prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/AppError';
import { Errors } from '@/lib/errors/errors';
import { BaseService } from './BaseService';

export class CategoryService extends BaseService {
  async createCategory(input: CreateCategoryRequest): Promise<AdminCategoryInfoDTO> {
    return this.rejectDuplicateName(() =>
      this.db.$transaction(async (tx) => {
        const row = await new CategoryRepository(tx).insert({
          name: input.name,
          allows_toppings: input.allowsToppings,
          allows_sauces: input.allowsSauces,
        });
        return this.toDTO(row);
      }),
    );
  }

  async updateCategory(id: number, input: UpdateCategoryRequest): Promise<AdminCategoryInfoDTO> {
    return this.rejectDuplicateName(() =>
      this.db.$transaction(async (tx) => {
        const categories = new CategoryRepository(tx);
        const current = await categories.lockActive(id);
        if (!current) throw new AppError('NOT_FOUND');

        const updated = await categories.update(id, {
          name: input.name ?? current.name,
          allows_toppings: input.allowsToppings ?? current.allows_toppings,
          allows_sauces: input.allowsSauces ?? current.allows_sauces,
        });

        // Products must not keep toppings of a kind that the category no longer allows
        if (!updated.allows_toppings) await this.unassign(tx, id, 'TOPPING');
        if (!updated.allows_sauces) await this.unassign(tx, id, 'SAUCE');
        return this.toDTO(updated);
      }),
    );
  }

  /** Removes an empty category. Its products and the combos that offer it must be dealt with first. */
  async deleteCategory(id: number): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const categories = new CategoryRepository(tx);
      if (!(await categories.lockActive(id))) throw new AppError('NOT_FOUND');

      const product = await tx.products.findFirst({ where: { category_id: id, is_archived: false } });
      if (product) throw new AppError('CATEGORY_NOT_EMPTY');

      const slot = await tx.comboComponents.findFirst({
        where: { choice_category_id: id, combo: { is_archived: false } },
        include: { combo: true },
      });
      if (slot) throw Errors.usedInCombo(slot.combo.name);

      // What is left belongs to combos that were already removed
      await tx.comboComponents.deleteMany({ where: { choice_category_id: id } });
      await categories.remove(id);
    });
  }

  private async unassign(
    tx: Prisma.TransactionClient,
    categoryId: number,
    kind: 'TOPPING' | 'SAUCE',
  ): Promise<void> {
    await tx.productToppings.deleteMany({
      where: { product: { category_id: categoryId }, topping: { kind } },
    });
  }

  private async rejectDuplicateName<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (err) {
      if (this.isUniqueViolation(err)) throw new AppError('DUPLICATE_NAME');
      throw err;
    }
  }

  private toDTO(row: CategoryRow): AdminCategoryInfoDTO {
    return {
      id: row.category_id,
      name: row.name,
      sortOrder: row.sort_order,
      allowsToppings: row.allows_toppings,
      allowsSauces: row.allows_sauces,
    };
  }
}
