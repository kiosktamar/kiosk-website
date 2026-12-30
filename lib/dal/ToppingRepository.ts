// lib/dal/ToppingRepository.ts — SQL for locking and removing rows of the "Toppings" table.

import { Prisma } from '@/lib/db';
import { MenuRepository } from './MenuRepository';

export class ToppingRepository extends MenuRepository<{ topping_id: number }> {
  protected selectActiveForUpdate(id: number) {
    return Prisma.sql`
      SELECT topping_id FROM "Toppings"
      WHERE topping_id = ${id} AND NOT is_archived
      FOR UPDATE
    `;
  }

  protected selectIsInHistory(id: number) {
    return Prisma.sql`SELECT EXISTS (SELECT 1 FROM "OrderItemToppings" WHERE topping_id = ${id}) AS used`;
  }

  protected archiveRow(id: number) {
    return Prisma.sql`
      UPDATE "Toppings" SET is_archived = true, is_available = false WHERE topping_id = ${id}
    `;
  }

  protected deleteRow(id: number) {
    return Prisma.sql`DELETE FROM "Toppings" WHERE topping_id = ${id}`;
  }
}
