import { route, json } from '@/lib/http';
import type { KioskStatusDTO } from '@/lib/contracts/api';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const status = await services.kiosk.getStatus();
  return json<KioskStatusDTO>(status);
});

