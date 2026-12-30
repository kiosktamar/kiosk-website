// lib/validation/categories.ts — validation schemas for menu category admin operations.

import { z } from 'zod';
import type { CreateCategoryRequest, UpdateCategoryRequest } from '@/lib/contracts/api';
import { CATEGORY_NAME_MAX } from '@/lib/contracts/limits';

const categoryNameSchema = z
  .string()
  .trim()
  .min(1, 'שם הקטגוריה לא יכול להיות ריק')
  .max(CATEGORY_NAME_MAX, `שם הקטגוריה יכול להכיל עד ${CATEGORY_NAME_MAX} תווים`);

export const createCategorySchema = z.strictObject({
  name: categoryNameSchema,
  allowsToppings: z.boolean(),
  allowsSauces: z.boolean(),
}) satisfies z.ZodType<CreateCategoryRequest>;

export const updateCategorySchema = z
  .strictObject({
    name: categoryNameSchema.optional(),
    allowsToppings: z.boolean().optional(),
    allowsSauces: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'יש לעדכן לפחות שדה אחד',
  }) satisfies z.ZodType<UpdateCategoryRequest>;
