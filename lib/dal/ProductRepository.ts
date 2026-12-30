// lib/dal/ProductRepository.ts — SQL for locking and removing rows of the "Products" table.

import { Prisma } from '@/lib/db';
import { MenuRepository } from './MenuRepository';

export class ProductRepository extends MenuRepository<{ product_id: number }> {
  protected selectActiveForUpdate(id: number) {
    return Prisma.sql`
      SELECT product_id FROM "Products"
      WHERE product_id = ${id} AND NOT is_archived
      FOR UPDATE
    `;
  }

  protected selectIsInHistory(id: number) {
    return Prisma.sql`SELECT EXISTS (SELECT 1 FROM "OrderItems" WHERE product_id = ${id}) AS used`;
  }

  protected archiveRow(id: number) {
    return Prisma.sql`UPDATE "Products" SET is_archived = true, updated_at = now() WHERE product_id = ${id}`;
  }

  protected deleteRow(id: number) {
    return Prisma.sql`DELETE FROM "Products" WHERE product_id = ${id}`;
  }
}
