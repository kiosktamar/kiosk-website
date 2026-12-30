// lib/dal/CategoryRepository.ts — SQL access to the "Categories" table.

import { Prisma } from '@/lib/db';
import { MenuRepository } from './MenuRepository';

export type CategoryRow = {
  category_id: number;
  name: string;
  sort_order: number;
  allows_toppings: boolean;
  allows_sauces: boolean;
};

export type CategoryValues = Pick<CategoryRow, 'name' | 'allows_toppings' | 'allows_sauces'>;

const COLUMNS = Prisma.sql`category_id, name, sort_order, allows_toppings, allows_sauces`;

export class CategoryRepository extends MenuRepository<CategoryRow> {
  /** Adds the category at the end of the menu. */
  async insert(values: CategoryValues): Promise<CategoryRow> {
    const row = await this.queryOne(Prisma.sql`
      INSERT INTO "Categories" (name, allows_toppings, allows_sauces, sort_order)
      SELECT ${values.name}, ${values.allows_toppings}, ${values.allows_sauces},
             COALESCE(MAX(sort_order), 0) + 1
      FROM "Categories"
      WHERE NOT is_archived
      RETURNING ${COLUMNS}
    `);
    return row!;
  }

  async update(id: number, values: CategoryValues): Promise<CategoryRow> {
    const row = await this.queryOne(Prisma.sql`
      UPDATE "Categories"
      SET name = ${values.name},
          allows_toppings = ${values.allows_toppings},
          allows_sauces = ${values.allows_sauces}
      WHERE category_id = ${id}
      RETURNING ${COLUMNS}
    `);
    return row!;
  }

  protected selectActiveForUpdate(id: number) {
    return Prisma.sql`
      SELECT ${COLUMNS} FROM "Categories"
      WHERE category_id = ${id} AND NOT is_archived
      FOR UPDATE
    `;
  }

  /** The products of past orders still belong to their category. */
  protected selectIsInHistory(id: number) {
    return Prisma.sql`SELECT EXISTS (SELECT 1 FROM "Products" WHERE category_id = ${id}) AS used`;
  }

  protected archiveRow(id: number) {
    return Prisma.sql`UPDATE "Categories" SET is_archived = true WHERE category_id = ${id}`;
  }

  protected deleteRow(id: number) {
    return Prisma.sql`DELETE FROM "Categories" WHERE category_id = ${id}`;
  }
}
