// lib/services/MenuDraftService.ts — turns the manager's free text into a draft menu item with an LLM.
//
// The model must answer in JSON that matches ExtractedItemSchema. The answer is treated as untrusted
// input: it is checked against the database and the system limits, and it only fills the form.
// Nothing is saved until the manager reviews it and submits through POST /api/admin/products.

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { Db } from '@/lib/db';
import type { MenuDraftDTO } from '@/lib/contracts/api';
import { DESCRIPTION_MAX, PRICE_MAX_AGOROT, PRODUCT_NAME_MAX } from '@/lib/contracts/limits';
import { AppError } from '@/lib/errors/AppError';
import { BaseService } from './BaseService';

const MODEL = 'claude-opus-5-6';
const TIMEOUT_MS = 30_000;

const ExtractedItemSchema = z.object({
  name: z.string().nullable().describe('שם הפריט בעברית, בלי המחיר. null אם הטקסט אינו מתאר פריט לתפריט'),
  categoryId: z.number().nullable().describe('מזהה קטגוריה מהרשימה. null אם אף קטגוריה לא מתאימה'),
  priceShekels: z.number().nullable().describe('המחיר בשקלים. null אם לא נכתב מחיר'),
  productType: z.enum(['SINGLE', 'COMBO']).describe('COMBO רק לעסקית שמורכבת מכמה פריטים'),
  description: z.string().nullable().describe('תיאור קצר, רק מפרטים שנכתבו בטקסט. null אם אין'),
});

export type ExtractedItem = z.infer<typeof ExtractedItemSchema>;
export type CategoryOption = { id: number; name: string };
export type ItemExtractor = (text: string, categories: CategoryOption[]) => Promise<ExtractedItem>;

async function extractWithClaude(text: string, categories: CategoryOption[]): Promise<ExtractedItem> {
  const client = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(ExtractedItemSchema) },
    system:
      'אתה מחלץ פרטי פריט לתפריט של קיוסק מתוך טקסט חופשי של המנהל. ' +
      'השתמש רק במידע שנכתב בטקסט ואל תמציא מחיר או מרכיבים. ' +
      `הקטגוריות הקיימות: ${JSON.stringify(categories)}`,
    messages: [{ role: 'user', content: text }],
  });

  if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
    throw new Error(`No usable model output: ${response.stop_reason}`);
  }
  return response.parsed_output;
}

export class MenuDraftService extends BaseService {
  constructor(
    db: Db,
    private readonly extract: ItemExtractor = extractWithClaude,
  ) {
    super(db);
  }

  async createDraft(text: string): Promise<MenuDraftDTO> {
    const rows = await this.db.categories.findMany({
      where: { is_archived: false },
      select: { category_id: true, name: true },
      orderBy: { sort_order: 'asc' },
    });
    const categories = rows.map((c) => ({ id: c.category_id, name: c.name }));

    let item: ExtractedItem;
    try {
      item = await this.extract(text, categories);
    } catch (err) {
      // Missing key, network failure, rate limit, refusal or an answer that does not match the schema
      const status = err instanceof Anthropic.APIError ? err.status : undefined;
      console.error('[ai] menu draft failed', err instanceof Error ? err.name : 'UnknownError', status ?? '');
      throw new AppError('AI_UNAVAILABLE');
    }

    const name = item.name?.trim().slice(0, PRODUCT_NAME_MAX).trim();
    if (!name) {
      throw new AppError('AI_NO_MENU_ITEM');
    }

    return {
      name,
      categoryId: categories.some((c) => c.id === item.categoryId) ? item.categoryId : null,
      priceAgorot: this.toAgorot(item.priceShekels),
      productType: item.productType,
      description: item.description?.trim().slice(0, DESCRIPTION_MAX).trim() || null,
    };
  }

  /** An impossible price becomes null, so the manager is asked to type it. */
  private toAgorot(shekels: number | null): number | null {
    if (shekels === null) return null;
    const agorot = Math.round(shekels * 100);
    return Number.isFinite(agorot) && agorot >= 0 && agorot <= PRICE_MAX_AGOROT ? agorot : null;
  }
}
