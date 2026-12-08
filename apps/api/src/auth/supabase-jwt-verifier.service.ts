import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from 'jose';
import type { AuthenticatedUser } from './authenticated-user';

@Injectable()
export class SupabaseJwtVerifier {
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;
  private readonly issuer: string;
  private readonly localJwtSecret?: Uint8Array;
  private readonly allowLocalHs256: boolean;

  constructor(@Inject(ConfigService) config: ConfigService) {
    const jwksUrl = new URL(config.getOrThrow<string>('SUPABASE_JWKS_URL'));
    const supabaseUrl = new URL(config.getOrThrow<string>('SUPABASE_URL'));
    const appEnv = config.get<string>('APP_ENV') ?? 'local';
    const localJwtSecret = config.get<string>('SUPABASE_JWT_SECRET')?.trim();

    const nodeEnv = config.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    const isLoopbackSupabase = ['localhost', '127.0.0.1', '::1'].includes(supabaseUrl.hostname);
    this.allowLocalHs256 =
      (appEnv === 'local' || appEnv === 'test') && nodeEnv !== 'production' && isLoopbackSupabase;
    if (localJwtSecret && !this.allowLocalHs256) {
      throw new Error(
        'SUPABASE_JWT_SECRET is permitted only for loopback local/test Supabase URLs; use asymmetric signing keys for hosted environments.',
      );
    }
    if (localJwtSecret && localJwtSecret.length < 32) {
      throw new Error('SUPABASE_JWT_SECRET must contain at least 32 characters.');
    }
    this.localJwtSecret = localJwtSecret ? new TextEncoder().encode(localJwtSecret) : undefined;

    this.jwks = createRemoteJWKSet(jwksUrl, {
      timeoutDuration: 5_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000,
    });
    this.issuer = new URL('/auth/v1', supabaseUrl).toString().replace(/\/$/, '');
  }

  async verify(accessToken: string): Promise<AuthenticatedUser> {
    try {
      const header = decodeProtectedHeader(accessToken);
      const verification =
        header.alg === 'HS256'
          ? await jwtVerify(accessToken, this.getLocalHs256Key(), {
              issuer: this.issuer,
              audience: 'authenticated',
              algorithms: ['HS256'],
            })
          : await jwtVerify(accessToken, this.jwks, {
              issuer: this.issuer,
              audience: 'authenticated',
              algorithms: ['ES256', 'RS256'],
            });
      const { payload } = verification;

      if (
        typeof payload.sub !== 'string' ||
        payload.sub.length === 0 ||
        payload.role !== 'authenticated' ||
        payload.is_anonymous === true
      ) {
        throw new UnauthorizedException('Invalid access token');
      }

      return {
        id: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : null,
        sessionId: typeof payload.session_id === 'string' ? payload.session_id : null,
      };
    } catch {
      // Do not leak JWT validation details to clients.
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  private getLocalHs256Key(): Uint8Array {
    if (!this.allowLocalHs256 || !this.localJwtSecret) {
      throw new UnauthorizedException(
        'Legacy HS256 access tokens are disabled outside explicitly configured local development.',
      );
    }
    return this.localJwtSecret;
  }
}
