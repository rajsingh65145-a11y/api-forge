import { z } from 'zod';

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
  id: z.string().optional(),
  key: z.string().max(512, 'Key is too long'),
  value: z.string().max(16384, 'Value is too long'),
  enabled: z.boolean().optional().default(true),
  description: z.string().optional(),
});

const authSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('none'),
  }),
  z.object({
    type: z.literal('bearer'),
    token: z.string().min(1, 'Bearer token is required').max(8192),
  }),
  z.object({
    type: z.literal('basic'),
    username: z.string().max(1024),
    password: z.string().max(1024),
  }),
  z.object({
    type: z.literal('api-key'),
    key: z.string().min(1, 'API key name is required').max(512),
    value: z.string().max(8192),
    addTo: z.enum(['header', 'query']).optional().default('header'),
  }),
]);

export const executeRequestSchema = z.object({
  body: z.object({
    method: z.enum(HTTP_METHODS, {
      errorMap: () => ({ message: 'Unsupported HTTP method' }),
    }),
    url: z
      .string({ required_error: 'URL is required' })
      .trim()
      .min(1, 'URL is required')
      .max(4096, 'URL is too long'),
    headers: z.array(keyValuePairSchema).max(50, 'Too many headers').optional().default([]),
    params: z.array(keyValuePairSchema).max(50, 'Too many query parameters').optional().default([]),
    bodyType: z.enum(BODY_TYPES).optional().default('none'),
    body: z
      .union([
        z.string().max(1024 * 1024, 'Request body cannot exceed 1 MB'),
        z.record(z.unknown()),
        z.array(z.unknown()),
        z.null(),
      ])
      .optional()
      .default(null),
    timeout: z
      .number()
      .int('Timeout must be an integer')
      .min(100, 'Timeout must be at least 100 ms')
      .max(30000, 'Timeout cannot exceed 30000 ms')
      .optional()
      .default(10000),
    followRedirects: z.boolean().optional().default(true),
    auth: authSchema.optional(),
  }),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export type ExecuteRequestInput = z.infer<typeof executeRequestSchema>['body'];
export type KeyValueInput = z.infer<typeof keyValuePairSchema>;
export type RequestAuthInput = z.infer<typeof authSchema>;
