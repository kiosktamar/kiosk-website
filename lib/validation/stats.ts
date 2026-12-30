// lib/validation/stats.ts — validation schema for the sales report filters (query string).

import { z } from 'zod';
import type { SalesReportQuery } from '@/lib/contracts/api';
import { REPORT_DAYS_MAX, REPORT_SEARCH_MAX } from '@/lib/contracts/limits';
import { idSchema } from './common';

export const salesReportQuerySchema = z.strictObject({
  days: z.coerce
    .number({ error: 'טווח הימים אינו תקין' })
    .int('טווח הימים חייב להיות מספר שלם')
    .min(1, 'טווח הימים חייב להיות לפחות יום אחד')
    .max(REPORT_DAYS_MAX, `אפשר להציג עד ${REPORT_DAYS_MAX} ימים`),
  categoryId: z.coerce.number({ error: 'הקטגוריה אינה תקינה' }).pipe(idSchema).optional(),
  search: z
    .string()
    .trim()
    .max(REPORT_SEARCH_MAX, `אפשר לחפש עד ${REPORT_SEARCH_MAX} תווים`)
    .optional(),
  sort: z.enum(['UNITS', 'REVENUE', 'NAME'], { error: 'המיון אינו תקין' }),
}) satisfies z.ZodType<SalesReportQuery>;
