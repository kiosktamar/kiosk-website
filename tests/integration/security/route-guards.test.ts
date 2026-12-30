import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { adminCookie, createStudent } from '@/tests/helpers/auth';
import { resetDatabase } from '@/tests/helpers/db';
import { callRoute } from '@/tests/helpers/request';

type GuardTier = 'ADMIN' | 'STUDENT' | 'AUTHENTICATED' | 'PUBLIC';
type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

const ROUTE_GUARD_TABLE: Record<string, GuardTier> = {
  '/api/admin/categories': 'ADMIN',
  '/api/admin/categories/[id]': 'ADMIN',
  '/api/admin/kiosk': 'ADMIN',
  '/api/admin/orders': 'ADMIN',
  '/api/admin/orders/[id]/status': 'ADMIN',
  '/api/admin/password': 'ADMIN',
  '/api/admin/products': 'ADMIN',
  '/api/admin/products/[id]': 'ADMIN',
  '/api/admin/products/[id]/combo': 'ADMIN',
  '/api/admin/products/[id]/toppings': 'ADMIN',
  '/api/admin/products/draft': 'ADMIN',
  '/api/admin/stats': 'ADMIN',
  '/api/admin/stats/sales': 'ADMIN',
  '/api/admin/stats/sales/export': 'ADMIN',
  '/api/admin/toppings': 'ADMIN',
  '/api/admin/toppings/[id]': 'ADMIN',
  '/api/admin/users': 'ADMIN',
  '/api/admin/users/[id]': 'ADMIN',
  '/api/admin/users/[id]/reset-password': 'ADMIN',

  '/api/menu': 'STUDENT',
  '/api/orders': 'STUDENT',
  '/api/orders/mine': 'STUDENT',

  '/api/auth/me': 'AUTHENTICATED',
  '/api/account': 'AUTHENTICATED',
  '/api/account/password': 'AUTHENTICATED',

  '/api/health': 'PUBLIC',
  '/api/kiosk/status': 'PUBLIC',
  '/api/auth/check-phone': 'PUBLIC',
  '/api/auth/register': 'PUBLIC',
  '/api/auth/login': 'PUBLIC',
  '/api/auth/logout': 'PUBLIC',
};

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'];
const MUTATING_METHODS = new Set<HttpMethod>(['POST', 'PATCH', 'PUT', 'DELETE']);

function collectRouteFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectRouteFiles(fullPath));
    } else if (entry.isFile() && entry.name === 'route.ts') {
      results.push(fullPath);
    }
  }

  return results.sort();
}

function toApiRoutePath(filePath: string, apiRoot: string): string {
  const rel = path.relative(apiRoot, path.dirname(filePath)).split(path.sep).join('/');
  return rel ? `/api/${rel}` : '/api';
}

describe('API route guards & CSRF Origin checks', () => {
  let studentToken = '';
  let adminToken = '';

  beforeAll(async () => {
    await resetDatabase();
    const student = await createStudent({ phone: '0549990001', fullName: 'בדיקת הרשאות' });
    studentToken = student.cookie;
    adminToken = await adminCookie();
  });

  it('enforces auth, role guards, and Origin header across every app/api/**/route.ts', async () => {
    const apiRoot = path.resolve(process.cwd(), 'app', 'api');
    const routeFiles = collectRouteFiles(apiRoot);
    const discoveredRoutes = routeFiles.map((f) => toApiRoutePath(f, apiRoot));

    // Fail if any route.ts is missing from ROUTE_GUARD_TABLE
    const unlisted = discoveredRoutes.filter((r) => !(r in ROUTE_GUARD_TABLE));
    expect(unlisted, `Unlisted routes in ROUTE_GUARD_TABLE: ${unlisted.join(', ')}`).toEqual([]);

    // Fail if ROUTE_GUARD_TABLE has stale entries
    const stale = Object.keys(ROUTE_GUARD_TABLE).filter((r) => !discoveredRoutes.includes(r));
    expect(stale, `Stale routes in ROUTE_GUARD_TABLE: ${stale.join(', ')}`).toEqual([]);

    for (const filePath of routeFiles) {
      const routePath = toApiRoutePath(filePath, apiRoot);
      const tier = ROUTE_GUARD_TABLE[routePath];
      const mod = (await import(pathToFileURL(filePath).href)) as Record<string, unknown>;

      const hasDynamicId = routePath.includes('[id]');
      const params = hasDynamicId ? { id: '999999' } : undefined;
      const concreteUrl = hasDynamicId ? routePath.replace('[id]', '999999') : routePath;

      for (const method of HTTP_METHODS) {
        const handler = mod[method];
        if (typeof handler !== 'function') continue;

        const isMutating = MUTATING_METHODS.has(method);
        const body = isMutating ? {} : undefined;

        // 1. No cookie check
        const unauthRes = await callRoute(handler as never, {
          method,
          url: concreteUrl,
          body,
          params,
        });

        if (tier === 'PUBLIC') {
          expect(unauthRes.status, `${method} ${routePath} (public, no cookie)`).not.toBe(401);
        } else {
          expect(unauthRes.status, `${method} ${routePath} (no cookie)`).toBe(401);
        }

        // 2. Student cookie & Admin cookie checks
        if (tier === 'ADMIN') {
          const studentRes = await callRoute(handler as never, {
            method,
            url: concreteUrl,
            body,
            params,
            cookie: studentToken,
          });
          expect(studentRes.status, `${method} ${routePath} (student cookie)`).toBe(403);

          const adminRes = await callRoute(handler as never, {
            method,
            url: concreteUrl,
            body,
            params,
            cookie: adminToken,
          });
          expect([401, 403], `${method} ${routePath} (admin cookie)`).not.toContain(adminRes.status);
        } else if (tier === 'STUDENT') {
          const studentRes = await callRoute(handler as never, {
            method,
            url: concreteUrl,
            body,
            params,
            cookie: studentToken,
          });
          expect([401, 403], `${method} ${routePath} (student cookie)`).not.toContain(
            studentRes.status,
          );

          const adminRes = await callRoute(handler as never, {
            method,
            url: concreteUrl,
            body,
            params,
            cookie: adminToken,
          });
          expect(adminRes.status, `${method} ${routePath} (admin cookie)`).toBe(403);
        } else if (tier === 'AUTHENTICATED') {
          const studentRes = await callRoute(handler as never, {
            method,
            url: concreteUrl,
            body,
            params,
            cookie: studentToken,
          });
          expect([401, 403], `${method} ${routePath} (student cookie)`).not.toContain(
            studentRes.status,
          );

          const adminRes = await callRoute(handler as never, {
            method,
            url: concreteUrl,
            body,
            params,
            cookie: adminToken,
          });
          expect([401, 403], `${method} ${routePath} (admin cookie)`).not.toContain(
            adminRes.status,
          );
        }

        // 3. Missing Origin header check on POST / PATCH / PUT / DELETE
        if (isMutating) {
          const cookieForOriginCheck =
            tier === 'ADMIN' ? adminToken : tier === 'PUBLIC' ? undefined : studentToken;

          const badOriginRes = await callRoute(handler as never, {
            method,
            url: concreteUrl,
            body,
            params,
            cookie: cookieForOriginCheck,
            origin: null,
          });
          expect(badOriginRes.status, `${method} ${routePath} (missing Origin)`).toBe(403);
          expect(badOriginRes.json?.error?.code, `${method} ${routePath} (BAD_ORIGIN code)`).toBe(
            'BAD_ORIGIN',
          );
        }
      }
    }
  });
});
