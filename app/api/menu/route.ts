import { route, json } from '@/lib/http';
import type { MenuResponse } from '@/lib/contracts/api';
import { requireStudent } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireStudent(req);
  const menu = await services.inventory.getMenu();
  return json<MenuResponse>(menu);
});

