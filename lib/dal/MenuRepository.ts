// lib/dal/MenuRepository.ts — abstract base of the data-access classes for things the manager can remove.
//
// These classes hold hand-written SQL where Prisma has no equivalent (SELECT ... FOR UPDATE).
// Every ${value} in a Prisma.sql template is sent to the database as a parameter ($1, $2, ...),
// never joined into the SQL text.

import type { Prisma } from '@/lib/db';

export abstract class MenuRepository<TRow extends object> {
  /** Must be a transaction client: the lock taken by lockActive lasts until the transaction ends. */
  constructor(protected readonly tx: Prisma.TransactionClient) {}

  /**
   * Finds a row that was not removed and locks it. An order that uses the same row waits
   * until we finish, so the row cannot enter an order between the check and the removal.
   */
  async lockActive(id: number): Promise<TRow | null> {
    return this.queryOne(this.selectActiveForUpdate(id));
  }

  /**
   * Removes a locked row. A row that past orders point to is archived, so the order history
   * and the reports stay correct. Any other row is really deleted.
   */
  async remove(id: number): Promise<void> {
    const rows = await this.tx.$queryRaw<{ used: boolean }[]>(this.selectIsInHistory(id));
    await this.tx.$executeRaw(rows[0].used ? this.archiveRow(id) : this.deleteRow(id));
  }

  protected async queryOne(sql: Prisma.Sql): Promise<TRow | null> {
    const rows = await this.tx.$queryRaw<TRow[]>(sql);
    return rows[0] ?? null;
  }

  protected abstract selectActiveForUpdate(id: number): Prisma.Sql;
  /** Must return one row with a boolean column named "used". */
  protected abstract selectIsInHistory(id: number): Prisma.Sql;
  protected abstract archiveRow(id: number): Prisma.Sql;
  protected abstract deleteRow(id: number): Prisma.Sql;
}
