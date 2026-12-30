// lib/services/BaseService.ts — abstract base class of every service in the business-logic layer.
// Type-only import for Db to enable unit testing without loading lib/db.ts runtime.

import type { Db } from '@/lib/db';

type RawQueryErrorMeta = { driverAdapterError?: { cause?: { originalCode?: string } } };

/**
 * Holds what all services share: the injected database client and the recognition of
 * database errors. It is abstract because "a service" on its own has no meaning.
 */
export abstract class BaseService {
  constructor(protected readonly db: Db) {}

  /** A row with the same unique value already exists. */
  protected isUniqueViolation(err: unknown): boolean {
    if (!(err instanceof Error) || !('code' in err)) return false;
    if (err.code === 'P2002') return true; // reported by Prisma's own operations

    // Hand-written SQL fails with the general code P2010, and PostgreSQL's code is inside
    const meta = 'meta' in err ? (err.meta as RawQueryErrorMeta | undefined) : undefined;
    return err.code === 'P2010' && meta?.driverAdapterError?.cause?.originalCode === '23505';
  }
}
