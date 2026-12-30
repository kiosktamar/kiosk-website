import { route, json, parseBody } from '@/lib/http';
import type { MenuDraftResponse } from '@/lib/contracts/api';
import { menuDraftSchema } from '@/lib/validation';
import { requireAdmin } from '@/lib/auth/guards';
import { services } from '@/lib/services';

export const dynamic = 'force-dynamic';

export const POST = route(async (req) => {
  await requireAdmin(req);
  const body = await parseBody(req, menuDraftSchema);
  const draft = await services.menuDrafts.createDraft(body.text);
  return json<MenuDraftResponse>({ draft });
});
