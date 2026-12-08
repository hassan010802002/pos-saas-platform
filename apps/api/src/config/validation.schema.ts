import * as Joi from 'joi';

export const environmentSchema = Joi.object({
  APP_ENV: Joi.string().valid('local', 'test', 'staging', 'production').default('local'),
  PORT: Joi.number().port().default(3000),
  CORS_ORIGINS: Joi.string().required(),
  SUPABASE_URL: Joi.string().uri().required(),
  SUPABASE_PUBLISHABLE_KEY: Joi.string().required(),
  SUPABASE_JWKS_URL: Joi.string().uri().required(),
  // Only used to verify the default local Supabase HS256 tokens. Never configure in production.
  SUPABASE_JWT_SECRET: Joi.string().min(32).empty('').optional(),
  // Reserved for the background worker. Nothing in the API reads it yet, so it
  // is optional: requiring an unused connection string blocked start-up for
  // no benefit.
  REDIS_URL: Joi.string().uri().optional(),
});
