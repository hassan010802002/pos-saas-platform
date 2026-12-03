import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { SupabaseJwtVerifier } from './supabase-jwt-verifier.service';

const userId = '11111111-1111-4111-8111-111111111111';
const supabaseUrl = 'http://127.0.0.1:54321';
const issuer = `${supabaseUrl}/auth/v1`;
const localSecret = 'local-supabase-jwt-secret-for-tests-123456';

function makeConfig(
  appEnv: 'local' | 'test' | 'staging' | 'production',
  jwtSecret?: string,
  nodeEnv = 'test',
): ConfigService {
  const values: Record<string, string> = {
    APP_ENV: appEnv,
    NODE_ENV: nodeEnv,
    SUPABASE_URL: supabaseUrl,
    SUPABASE_JWKS_URL: `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
  };
  if (jwtSecret) values.SUPABASE_JWT_SECRET = jwtSecret;

  return {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      const value = values[key];
      if (!value) throw new Error(`Missing config: ${key}`);
      return value;
    },
  } as unknown as ConfigService;
}

async function signLocalToken(claims: Record<string, unknown> = {}) {
  return new SignJWT({ role: 'authenticated', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(localSecret));
}

describe('SupabaseJwtVerifier', () => {
  it('verifies a local Supabase HS256 user token only when the local secret is explicitly configured', async () => {
    const verifier = new SupabaseJwtVerifier(makeConfig('local', localSecret));
    const token = await signLocalToken({ email: 'owner@example.test' });

    await expect(verifier.verify(token)).resolves.toEqual({
      id: userId,
      email: 'owner@example.test',
      sessionId: null,
    });
  });

  it('rejects anonymous tokens even when their signature is valid', async () => {
    const verifier = new SupabaseJwtVerifier(makeConfig('local', localSecret));
    const token = await signLocalToken({ is_anonymous: true });

    await expect(verifier.verify(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects HS256 tokens when no local-only secret is configured', async () => {
    const verifier = new SupabaseJwtVerifier(makeConfig('local'));
    const token = await signLocalToken();

    await expect(verifier.verify(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses shared JWT secrets in staging, production, or hosted Supabase URLs', () => {
    expect(
      () => new SupabaseJwtVerifier(makeConfig('production', localSecret, 'production')),
    ).toThrow(/only for loopback local\/test Supabase URLs/i);
    expect(() => new SupabaseJwtVerifier(makeConfig('staging', localSecret))).toThrow(
      /only for loopback local\/test Supabase URLs/i,
    );

    const hostedValues = {
      APP_ENV: 'local',
      NODE_ENV: 'development',
      SUPABASE_URL: 'https://example-project.supabase.co',
      SUPABASE_JWKS_URL: 'https://example-project.supabase.co/auth/v1/.well-known/jwks.json',
      SUPABASE_JWT_SECRET: localSecret,
    };
    const hostedConfig = {
      get: (key: string) => hostedValues[key as keyof typeof hostedValues],
      getOrThrow: (key: string) =>
        hostedValues[key as keyof typeof hostedValues] ??
        (() => {
          throw new Error(`Missing config: ${key}`);
        })(),
    } as unknown as ConfigService;
    expect(() => new SupabaseJwtVerifier(hostedConfig)).toThrow(
      /only for loopback local\/test Supabase URLs/i,
    );
  });

  it('rejects tokens whose signed role is not authenticated', async () => {
    const verifier = new SupabaseJwtVerifier(makeConfig('local', localSecret));
    const token = await signLocalToken({ role: 'anon' });

    await expect(verifier.verify(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects expired access tokens', async () => {
    const verifier = new SupabaseJwtVerifier(makeConfig('local', localSecret));
    const token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('-1s')
      .sign(new TextEncoder().encode(localSecret));

    await expect(verifier.verify(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects tokens with an unexpected audience', async () => {
    const verifier = new SupabaseJwtVerifier(makeConfig('local', localSecret));
    const token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience('anon')
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(localSecret));

    await expect(verifier.verify(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects tokens with an unexpected issuer', async () => {
    const verifier = new SupabaseJwtVerifier(makeConfig('local', localSecret));
    const wrongIssuerToken = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer('https://attacker.example.test/auth/v1')
      .setAudience('authenticated')
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(localSecret));

    await expect(verifier.verify(wrongIssuerToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
