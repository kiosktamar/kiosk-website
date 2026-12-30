// lib/services/BaseService.ts — abstract base class of every service in the business-logic layer.
// Type-only import for Db to enable unit testing without loading lib/db.ts runtime.

import type { Db } from '@/lib/db';

/**
 * Holds what all services share: the injected database client and the recognition of
 * database errors. It is abstract because "a service" on its own has no meaning.
 */
export abstract class BaseService {
  constructor(protected readonly db: Db) {}

  /** A row with the same unique value already exists (Prisma P2002). */
  protected isUniqueViolation(err: unknown): boolean {
    return this.databaseErrorCode(err) === 'P2002';
  }

  /** Another table still references the row (Prisma P2003). */
  protected isForeignKeyViolation(err: unknown): boolean {
    return this.databaseErrorCode(err) === 'P2003';
  }

  private databaseErrorCode(err: unknown): string | null {
    if (!(err instanceof Error) || !('code' in err)) return null;
    return typeof err.code === 'string' ? err.code : null;
  }
}
