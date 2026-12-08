import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { type Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from './jwt-auth.guard';
import { type SupabaseJwtVerifier } from './supabase-jwt-verifier.service';
import type { AuthenticatedUser } from './authenticated-user';

const verifiedUser: AuthenticatedUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'operator@example.test',
  sessionId: '22222222-2222-4222-8222-222222222222',
};

function makeContext(request: {
  headers: { authorization?: string };
  authUser?: AuthenticatedUser;
  accessToken?: string;
}): ExecutionContext {
  return {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  it('allows explicitly public routes without a bearer token', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(true),
    } as unknown as Reflector;
    const verifier = { verify: vi.fn() } as unknown as SupabaseJwtVerifier;
    const guard = new JwtAuthGuard(reflector, verifier);

    await expect(guard.canActivate(makeContext({ headers: {} }))).resolves.toBe(true);
    expect(verifier.verify).not.toHaveBeenCalled();
  });

  it('rejects requests without a bearer token', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const verifier = { verify: vi.fn() } as unknown as SupabaseJwtVerifier;
    const guard = new JwtAuthGuard(reflector, verifier);

    await expect(guard.canActivate(makeContext({ headers: {} }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(verifier.verify).not.toHaveBeenCalled();
  });

  it('verifies the token and attaches the signed user identity to the request', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const verifier = {
      verify: vi.fn().mockResolvedValue(verifiedUser),
    } as unknown as SupabaseJwtVerifier;
    const guard = new JwtAuthGuard(reflector, verifier);
    const request = { headers: { authorization: 'Bearer valid.test.token' } };

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(verifier.verify).toHaveBeenCalledWith('valid.test.token');
    expect(request).toMatchObject({
      authUser: verifiedUser,
      accessToken: 'valid.test.token',
    });
  });

  it('rejects malformed authorization headers', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const verifier = { verify: vi.fn() } as unknown as SupabaseJwtVerifier;
    const guard = new JwtAuthGuard(reflector, verifier);

    await expect(
      guard.canActivate(makeContext({ headers: { authorization: 'Basic not-a-bearer-token' } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
