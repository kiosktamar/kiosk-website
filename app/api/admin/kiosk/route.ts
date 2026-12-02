import { route, json, parseBody } from '@/lib/http';
import type { KioskStatusDTO } from '@/lib/contracts/api';
import { updateKioskSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const PATCH = route(async (req) => {
  await requireAdmin(req);
  const body = await parseBody(req, updateKioskSchema);
  const status = await services.kiosk.update(body);
  return json<KioskStatusDTO>(status);
});

