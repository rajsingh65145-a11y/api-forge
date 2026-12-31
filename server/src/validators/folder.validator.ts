import { z } from 'zod';
import { resourceIdSchema } from './collection.validator';

export const createFolderSchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'Folder name is required' })
      .trim()
      .min(1, 'Folder name cannot be empty')
      .max(120, 'Folder name must be at most 120 characters'),
    parentId: resourceIdSchema.nullable().optional().default(null),
  }),
  query: z.object({}).optional(),
  params: z.object({
    collectionId: resourceIdSchema,
  }),
});

export const listFoldersSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({
    collectionId: resourceIdSchema,
  }),
});

export const updateFolderSchema = z.object({
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(1, 'Folder name cannot be empty')
        .max(120, 'Folder name must be at most 120 characters')
        .optional(),
      parentId: resourceIdSchema.nullable().optional(),
    })
    .refine(
      (data) => data.name !== undefined || data.parentId !== undefined,
      { message: 'At least one field (name or parentId) must be provided' }
    ),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export const folderIdParamSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export type CreateFolderInput = z.infer<typeof createFolderSchema>['body'];
export type UpdateFolderInput = z.infer<typeof updateFolderSchema>['body'];
