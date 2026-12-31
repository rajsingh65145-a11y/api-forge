import { z } from 'zod';

export const resourceIdSchema = z
  .string()
  .trim()
  .min(1, 'ID is required')
  .max(64, 'ID is too long')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid resource ID format');

export const createCollectionSchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'Collection name is required' })
      .trim()
      .min(1, 'Collection name cannot be empty')
      .max(120, 'Collection name must be at most 120 characters'),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must be at most 1000 characters')
      .optional()
      .default(''),
  }),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const collectionIdParamSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export const updateCollectionSchema = z.object({
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(1, 'Collection name cannot be empty')
        .max(120, 'Collection name must be at most 120 characters')
        .optional(),
      description: z
        .string()
        .trim()
        .max(1000, 'Description must be at most 1000 characters')
        .optional(),
    })
    .refine(
      (data) => data.name !== undefined || data.description !== undefined,
      { message: 'At least one field (name or description) must be provided' }
    ),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export type CreateCollectionInput = z.infer<typeof createCollectionSchema>['body'];
export type UpdateCollectionInput = z.infer<typeof updateCollectionSchema>['body'];
