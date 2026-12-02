import * as Joi from 'joi';

export const environmentSchema = Joi.object({
  APP_ENV: Joi.string().valid('local', 'test', 'staging', 'production').default('local'),
  PORT: Joi.number().port().default(3000),
  CORS_ORIGINS: Joi.string().required(),
  SUPABASE_URL: Joi.string().uri().required(),
  SUPABASE_PUBLISHABLE_KEY: Joi.string().required(),
  SUPABASE_JWKS_URL: Joi.string().uri().required(),
  REDIS_URL: Joi.string().uri().required(),
});
