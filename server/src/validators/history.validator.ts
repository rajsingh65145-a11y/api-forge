import { z } from 'zod';
import { resourceIdSchema } from './collection.validator';

const HTTP_METHODS = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
] as const;

export const listHistorySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object({
    page: z.coerce
      .number()
      .int('Page must be an integer')
      .min(1, 'Page must be at least 1')
      .optional()
      .default(1),
    limit: z.coerce
      .number()
      .int('Limit must be an integer')
      .min(1, 'Limit must be at least 1')
      .max(100, 'Limit cannot exceed 100')
      .optional()
      .default(20),
    search: z.string().trim().max(500).optional(),
    method: z.enum(HTTP_METHODS).optional(),
    status: z.coerce.number().int().min(100).max(599).optional(),
    success: z
      .enum(['true', 'false'])
      .transform((val) => val === 'true')
      .optional(),
    from: z.string().datetime({ message: 'Invalid "from" ISO date' }).optional(),
    to: z.string().datetime({ message: 'Invalid "to" ISO date' }).optional(),
    sortBy: z.enum(['executedAt', 'timeMs']).optional().default('executedAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
  }),
});

export const historyIdParamSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export type ListHistoryQuery = z.infer<typeof listHistorySchema>['query'];
