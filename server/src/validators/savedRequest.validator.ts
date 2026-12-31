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

const BODY_TYPES = ['none', 'json', 'raw', 'form-data'] as const;

const keyValuePairSchema = z.object({
  id: z.string().max(64).optional(),
  key: z.string().max(512, 'Key is too long'),
  value: z.string().max(16384, 'Value is too long'),
  enabled: z.boolean().optional().default(true),
  description: z.string().max(512).optional(),
});

const savedAuthSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({
    type: z.literal('bearer'),
    token: z.string().max(8192),
  }),
  z.object({
    type: z.literal('basic'),
    username: z.string().max(1024),
    password: z.string().max(1024),
  }),
  z.object({
    type: z.literal('api-key'),
    key: z.string().max(512),
    value: z.string().max(8192),
    addTo: z.enum(['header', 'query']).optional().default('header'),
  }),
]);

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(4096, 'URL is too long')
  .refine(
    (val) => {
      if (val === '') return true;
      // Allow template variables like {{BASE_URL}}/users or valid http/https URLs
      if (val.includes('{{')) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'URL must be empty, contain {{variable}}, or use http:// or https://' }
  );

export const createSavedRequestSchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'Request name is required' })
      .trim()
      .min(1, 'Request name cannot be empty')
      .max(150, 'Request name must be at most 150 characters'),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must be at most 1000 characters')
      .optional()
      .default(''),
    method: z.enum(HTTP_METHODS).optional().default('GET'),
    url: optionalHttpUrlSchema.optional().default(''),
    params: z.array(keyValuePairSchema).max(100).optional().default([]),
    headers: z.array(keyValuePairSchema).max(100).optional().default([]),
    bodyType: z.enum(BODY_TYPES).optional().default('none'),
    body: z.string().max(5 * 1024 * 1024).optional().default(''),
    auth: savedAuthSchema.nullable().optional().default(null),
    folderId: resourceIdSchema.nullable().optional().default(null),
  }),
  query: z.object({}).optional(),
  params: z.object({
    collectionId: resourceIdSchema,
  }),
});

export const listSavedRequestsSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({
    folderId: resourceIdSchema.optional(),
  }),
  params: z.object({
    collectionId: resourceIdSchema,
  }),
});

export const savedRequestIdParamSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export const updateSavedRequestSchema = z.object({
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(1, 'Request name cannot be empty')
        .max(150, 'Request name must be at most 150 characters')
        .optional(),
      description: z
        .string()
        .trim()
        .max(1000, 'Description must be at most 1000 characters')
        .optional(),
      method: z.enum(HTTP_METHODS).optional(),
      url: optionalHttpUrlSchema.optional(),
      params: z.array(keyValuePairSchema).max(100).optional(),
      headers: z.array(keyValuePairSchema).max(100).optional(),
      bodyType: z.enum(BODY_TYPES).optional(),
      body: z.string().max(5 * 1024 * 1024).optional(),
      auth: savedAuthSchema.nullable().optional(),
      folderId: resourceIdSchema.nullable().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export type CreateSavedRequestInput = z.infer<
  typeof createSavedRequestSchema
>['body'];
export type UpdateSavedRequestInput = z.infer<
  typeof updateSavedRequestSchema
>['body'];
