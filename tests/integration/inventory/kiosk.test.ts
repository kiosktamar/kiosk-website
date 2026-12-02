import { describe, it, expect, beforeEach } from 'vitest';
import { GET as getKioskStatusRoute } from '@/app/api/kiosk/status/route';
import { PATCH as updateKioskRoute } from '@/app/api/admin/kiosk/route';
import { resetDatabase, testPrisma } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';
import { adminCookie, createStudent } from '@/tests/helpers/auth';

describe('Run 04 — Kiosk status & admin update', () => {
  let adminTok: string;

  beforeEach(async () => {
    await resetDatabase();
    adminTok = await adminCookie();
  });

  it('GET /api/kiosk/status after seed returns { open: false, closesAt: null } without cookie', async () => {
    const res = await callRoute(getKioskStatusRoute, {
      method: 'GET',
      url: '/api/kiosk/status',
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ open: false, closesAt: null });
  });

  it('admin opens kiosk without closing time -> { open: true, closesAt: null }', async () => {
    const res = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: true, closesAt: null },
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ open: true, closesAt: null });

    const statusRes = await callRoute(getKioskStatusRoute, {
      method: 'GET',
      url: '/api/kiosk/status',
    });
    expect(statusRes.json).toEqual({ open: true, closesAt: null });
  });

  it('admin opens kiosk with closing time in 2 hours -> open: true and closesAt', async () => {
    const twoHoursLater = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const res = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: true, closesAt: twoHoursLater },
    });
    expect(res.status).toBe(200);
    expect(res.json.open).toBe(true);
    expect(res.json.closesAt).toBe(twoHoursLater);
  });

  it('rejects closing times under 1 minute, over 10 hours, or in the past with 400 INVALID_CLOSE_TIME', async () => {
    // 30 seconds from now
    const tooSoon = new Date(Date.now() + 30 * 1000).toISOString();
    const res1 = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: true, closesAt: tooSoon },
    });
    expect(res1.status).toBe(400);
    expect(res1.json.error.code).toBe('INVALID_CLOSE_TIME');

    // 11 hours from now
    const tooLate = new Date(Date.now() + 11 * 60 * 60 * 1000).toISOString();
    const res2 = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: true, closesAt: tooLate },
    });
    expect(res2.status).toBe(400);
    expect(res2.json.error.code).toBe('INVALID_CLOSE_TIME');

    // In the past
    const inPast = new Date(Date.now() - 60 * 1000).toISOString();
    const res3 = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: true, closesAt: inPast },
    });
    expect(res3.status).toBe(400);
    expect(res3.json.error.code).toBe('INVALID_CLOSE_TIME');
  });

  it('rejects { isOpen: false, closesAt: <iso> } with 400 VALIDATION_ERROR', async () => {
    const futureTime = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const res = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: false, closesAt: futureTime },
    });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe('VALIDATION_ERROR');
  });

  it('closing kiosk deletes closing time from DB', async () => {
    // Open with time
    const twoHoursLater = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: true, closesAt: twoHoursLater },
    });

    // Close
    const closeRes = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: adminTok,
      body: { isOpen: false, closesAt: null },
    });
    expect(closeRes.status).toBe(200);
    expect(closeRes.json).toEqual({ open: false, closesAt: null });

    // Check directly in database
    const row = await testPrisma.kioskSettings.findUniqueOrThrow({ where: { id: 1 } });
    expect(row.is_open).toBe(false);
    expect(row.closes_at).toBeNull();
  });

  it('student attempting PATCH /api/admin/kiosk gets 403, guest gets 401', async () => {
    const student = await createStudent();
    const studentRes = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      cookie: student.cookie,
      body: { isOpen: true, closesAt: null },
    });
    expect(studentRes.status).toBe(403);
    expect(studentRes.json.error.code).toBe('FORBIDDEN');

    const guestRes = await callRoute(updateKioskRoute, {
      method: 'PATCH',
      url: '/api/admin/kiosk',
      body: { isOpen: true, closesAt: null },
    });
    expect(guestRes.status).toBe(401);
    expect(guestRes.json.error.code).toBe('UNAUTHENTICATED');
  });

  it('GET /api/kiosk/status returns closed once closes_at has passed without any cron or admin action', async () => {
    const expired = new Date(Date.now() - 1000);
    await testPrisma.kioskSettings.update({
      where: { id: 1 },
      data: { is_open: true, closes_at: expired },
    });

    const res = await callRoute(getKioskStatusRoute, {
      method: 'GET',
      url: '/api/kiosk/status',
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ open: false, closesAt: null });
  });
});

