import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    JWT_SECRET: z
      .string()
      .min(32, 'JWT_SECRET must be at least 32 characters long'),
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d+(s|m|h|d)$/, 'JWT_EXPIRES_IN must be a duration like 15m, 1h, or 1d')
      .default('1d'),
    PORT: z.coerce.number().int().positive().default(4000),
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    CLIENT_URL: z
      .string()
      .url('CLIENT_URL must be a valid URL')
      .default('http://localhost:5173'),
    ENVIRONMENT_ENCRYPTION_KEY: z
      .string({ required_error: 'ENVIRONMENT_ENCRYPTION_KEY is required' })
      .regex(
        /^[0-9a-fA-F]{64}$/,
        'ENVIRONMENT_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)'
      ),
    COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).optional(),
    COOKIE_DOMAIN: z.string().trim().min(1).optional(),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  })
  .superRefine((data, ctx) => {
    if (data.COOKIE_SAME_SITE === 'none' && data.NODE_ENV !== 'production') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SAME_SITE'],
        message: 'COOKIE_SAME_SITE="none" requires NODE_ENV="production" with HTTPS',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formatted = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${formatted}`);
}

export const env = parsed.data;
