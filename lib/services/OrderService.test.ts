// lib/services/OrderService.test.ts — unit tests for OrderService helpers.

import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/db', () => {
  class FakePrismaKnownRequestError extends Error {
    code: string;
    meta?: Record<string, unknown>;
    constructor(message: string, opts: { code: string; meta?: Record<string, unknown> }) {
      super(message);
      this.code = opts.code;
      this.meta = opts.meta;
    }
  }
  return {
    Prisma: {
      PrismaClientKnownRequestError: FakePrismaKnownRequestError,
    },
  };
});

import { Prisma } from '@/lib/db';
import { isOrderCodeConflict } from './OrderService';

describe('isOrderCodeConflict', () => {
  it('detects P2002 with classic Prisma array target', () => {
    const err = new (Prisma.PrismaClientKnownRequestError as unknown as new (
      msg: string,
      opts: { code: string; meta?: Record<string, unknown> },
    ) => Error)('Unique constraint failed', {
      code: 'P2002',
      meta: { target: ['order_code'] },
    });
    expect(isOrderCodeConflict(err)).toBe(true);
  });

  it('detects P2002 with Neon driver adapter constraint fields', () => {
    const err = new (Prisma.PrismaClientKnownRequestError as unknown as new (
      msg: string,
      opts: { code: string; meta?: Record<string, unknown> },
    ) => Error)('Unique constraint failed', {
      code: 'P2002',
      meta: {
        driverAdapterError: {
          cause: {
            constraint: {
              fields: ['order_code'],
            },
          },
        },
      },
    });
    expect(isOrderCodeConflict(err)).toBe(true);
  });

  it('returns false for P2002 on another field or non-P2002 errors', () => {
    const otherFieldErr = new (Prisma.PrismaClientKnownRequestError as unknown as new (
      msg: string,
      opts: { code: string; meta?: Record<string, unknown> },
    ) => Error)('Unique constraint failed', {
      code: 'P2002',
      meta: { target: ['phone'] },
    });
    expect(isOrderCodeConflict(otherFieldErr)).toBe(false);
    expect(isOrderCodeConflict(new Error('some other error'))).toBe(false);
  });
});
