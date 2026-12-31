import { z } from 'zod';
import { resourceIdSchema } from './collection.validator';

const VARIABLE_KEY_REGEX = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

export const variableKeySchema = z
  .string({ required_error: 'Variable key is required' })
  .trim()
  .min(1, 'Variable key cannot be empty')
  .max(128, 'Variable key must be at most 128 characters')
  .regex(
    VARIABLE_KEY_REGEX,
    'Variable key must start with a letter or underscore and contain only letters, numbers, underscores, dots, or hyphens'
  );

export const createEnvironmentSchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'Environment name is required' })
      .trim()
      .min(1, 'Environment name cannot be empty')
      .max(120, 'Environment name must be at most 120 characters'),
  }),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const updateEnvironmentSchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: 'Environment name is required' })
      .trim()
      .min(1, 'Environment name cannot be empty')
      .max(120, 'Environment name must be at most 120 characters'),
  }),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export const environmentIdParamSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({
    id: resourceIdSchema,
  }),
});

export const setActiveEnvironmentSchema = z.object({
  body: z.object({
    environmentId: resourceIdSchema.nullable(),
  }),
  query: z.object({}).optional(),
  params: z.object({}).optional(),
});

export const createVariableSchema = z.object({
  body: z.object({
    key: variableKeySchema,
    value: z.string().max(16384, 'Variable value is too long').default(''),
    enabled: z.boolean().optional().default(true),
    isSecret: z.boolean().optional().default(false),
    description: z
      .string()
      .trim()
      .max(500, 'Description must be at most 500 characters')
      .nullable()
      .optional(),
  }),
  query: z.object({}).optional(),
  params: z.object({
    environmentId: resourceIdSchema,
  }),
});

export const updateVariableSchema = z.object({
  body: z
    .object({
      key: variableKeySchema.optional(),
      value: z.string().max(16384, 'Variable value is too long').optional(),
      enabled: z.boolean().optional(),
      isSecret: z.boolean().optional(),
      description: z
        .string()
        .trim()
        .max(500, 'Description must be at most 500 characters')
        .nullable()
        .optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
  query: z.object({}).optional(),
  params: z.object({
    environmentId: resourceIdSchema,
    variableId: resourceIdSchema,
  }),
});

export const deleteVariableSchema = z.object({
  body: z.object({}).optional(),
  query: z.object({}).optional(),
  params: z.object({
    environmentId: resourceIdSchema,
    variableId: resourceIdSchema,
  }),
});

export type CreateEnvironmentInput = z.infer<
  typeof createEnvironmentSchema
>['body'];
export type UpdateEnvironmentInput = z.infer<
  typeof updateEnvironmentSchema
>['body'];
export type SetActiveEnvironmentInput = z.infer<
  typeof setActiveEnvironmentSchema
>['body'];
export type CreateVariableInput = z.infer<typeof createVariableSchema>['body'];
export type UpdateVariableInput = z.infer<typeof updateVariableSchema>['body'];
