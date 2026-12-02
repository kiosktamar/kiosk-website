// lib/services/KioskService.ts — kiosk operational status and closing schedule management.
// Type-only import for Db to enable unit testing without loading lib/db.ts runtime.

import type { Db } from '@/lib/db';
import { AppError } from '@/lib/errors/AppError';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import type { KioskStatusDTO, UpdateKioskRequest } from '@/lib/contracts/api';

export class KioskService {
  constructor(private readonly db: Db) {}

  /**
   * Pure status calculation:
   * open = is_open && (closes_at === null || closes_at > now)
   * closesAt = closes_at ISO string only when open is true and closes_at is set; otherwise null.
   */
  static computeStatus(
    s: { is_open: boolean; closes_at: Date | null },
    now: Date = new Date(),
  ): KioskStatusDTO {
    const open = s.is_open && (s.closes_at === null || s.closes_at.getTime() > now.getTime());
    const closesAt = open && s.closes_at !== null ? s.closes_at.toISOString() : null;
    return { open, closesAt };
  }

  /**
   * Fast, single query without includes, designed for polling every 30s.
   */
  async getStatus(now: Date = new Date()): Promise<KioskStatusDTO> {
    const settings = await this.db.kioskSettings.findUnique({
      where: { id: 1 },
      select: { is_open: true, closes_at: true },
    });

    if (!settings) {
      return { open: false, closesAt: null };
    }

    return KioskService.computeStatus(settings, now);
  }

  /**
   * Updates kiosk status and closes_at timestamp.
   * Uses upsert on id = 1 so recovery is automatic if row is missing.
   */
  async update(input: UpdateKioskRequest, now: Date = new Date()): Promise<KioskStatusDTO> {
    let isOpen = input.isOpen;
    let closesAt: Date | null = null;

    if (!isOpen) {
      isOpen = false;
      closesAt = null;
    } else if (input.closesAt === null) {
      isOpen = true;
      closesAt = null;
    } else {
      const closesAtDate = new Date(input.closesAt);
      if (!IsraelTime.isValidClosingTime(closesAtDate, now)) {
        throw new AppError('INVALID_CLOSE_TIME');
      }
      isOpen = true;
      closesAt = closesAtDate;
    }

    const updated = await this.db.kioskSettings.upsert({
      where: { id: 1 },
      update: {
        is_open: isOpen,
        closes_at: closesAt,
      },
      create: {
        id: 1,
        is_open: isOpen,
        closes_at: closesAt,
        max_open_orders: 2,
      },
      select: { is_open: true, closes_at: true },
    });

    return KioskService.computeStatus(updated, now);
  }

  /**
   * Used by OrderService (run 5) to verify kiosk is open and check maxOpenOrders limit.
   */
  async getOrderingSettings(
    now: Date = new Date(),
  ): Promise<{ open: boolean; maxOpenOrders: number }> {
    const settings = await this.db.kioskSettings.findUnique({
      where: { id: 1 },
      select: { is_open: true, closes_at: true, max_open_orders: true },
    });

    if (!settings) {
      return { open: false, maxOpenOrders: 2 };
    }

    const status = KioskService.computeStatus(settings, now);
    return { open: status.open, maxOpenOrders: settings.max_open_orders };
  }
}

