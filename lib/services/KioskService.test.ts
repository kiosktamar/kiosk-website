// lib/services/KioskService.test.ts — unit tests for KioskService.computeStatus.

import { describe, it, expect } from 'vitest';
import { KioskService } from './KioskService';

describe('KioskService.computeStatus', () => {
  const now = new Date('2026-10-21T12:00:00.000Z');

  it('returns open: true, closesAt: null when is_open is true and closes_at is null', () => {
    const status = KioskService.computeStatus({ is_open: true, closes_at: null }, now);
    expect(status).toEqual({
      open: true,
      closesAt: null,
    });
  });

  it('returns open: true and closesAt string when is_open is true and closes_at is in the future', () => {
    const future = new Date('2026-10-21T14:00:00.000Z');
    const status = KioskService.computeStatus({ is_open: true, closes_at: future }, now);
    expect(status).toEqual({
      open: true,
      closesAt: future.toISOString(),
    });
  });

  it('returns open: false, closesAt: null when is_open is true but closes_at has passed', () => {
    const past = new Date('2026-10-21T11:59:59.000Z');
    const status = KioskService.computeStatus({ is_open: true, closes_at: past }, now);
    expect(status).toEqual({
      open: false,
      closesAt: null,
    });
  });

  it('returns open: false, closesAt: null when is_open is false even with future closes_at', () => {
    const future = new Date('2026-10-21T14:00:00.000Z');
    const status = KioskService.computeStatus({ is_open: false, closes_at: future }, now);
    expect(status).toEqual({
      open: false,
      closesAt: null,
    });
  });

  it('returns open: false, closesAt: null exactly at closes_at time', () => {
    const status = KioskService.computeStatus({ is_open: true, closes_at: now }, now);
    expect(status).toEqual({
      open: false,
      closesAt: null,
    });
  });
});

