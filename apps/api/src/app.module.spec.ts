import { Test } from '@nestjs/testing';
import { VersioningType } from '@nestjs/common';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';

/**
 * Boots the real application module and exercises the HTTP surface.
 *
 * This test exists because the application could not start at all until the
 * constructor injections were made explicit. TypeScript's `isolatedModules`
 * setting elided the type-only imports, so the emitted `design:paramtypes`
 * was `[Function, Function]` and NestJS refused to resolve the dependencies:
 *
 *   UnknownDependenciesException: Nest can't resolve dependencies of the
 *   JwtAuthGuard (?, Function).
 *
 * The API compiled, passed every unit test and passed `nest build`, so
 * nothing in the existing suite noticed. Compiling is not starting.
 *
 * The environment has to be in place before `./app.module` is evaluated,
 * because `ConfigModule.forRoot()` validates the environment while the module
 * is being decorated. `vi.hoisted` runs its callback before any import in
 * this file is evaluated, which is what makes the static import below safe.
 */
vi.hoisted(() => {
  process.env.APP_ENV = 'test';
  process.env.CORS_ORIGINS = 'http://localhost:5173';
  process.env.SUPABASE_URL = 'http://127.0.0.1:55421';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  process.env.SUPABASE_JWKS_URL = 'http://127.0.0.1:55421/auth/v1/.well-known/jwks.json';
});

import { AppModule } from './app.module';

describe('application bootstrap', () => {
  let baseUrl = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
    await app.listen(0);

    const address = app.getHttpServer().address() as AddressInfo | null;
    baseUrl = `http://127.0.0.1:${address?.port ?? 0}`;
  });

  it('resolves the whole dependency injection graph', () => {
    expect(baseUrl).not.toBe('');
  });

  it('serves the public health route', async () => {
    const response = await fetch(`${baseUrl}/api/v1/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string };
    expect(body.status).toBe('ok');
  });

  it('rejects an unauthenticated request to a protected route', async () => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`);
    expect(response.status).toBe(401);
  });
});
