import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_ROUTE } from './auth.constants';
import type { AuthenticatedRequest } from './authenticated-request';
import { SupabaseJwtVerifier } from './supabase-jwt-verifier.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: SupabaseJwtVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const match = typeof authorization === 'string'
      ? /^Bearer\s+([^\s]+)$/i.exec(authorization.trim())
      : null;

    if (!match?.[1]) {
      throw new UnauthorizedException('Bearer access token is required');
    }

    const accessToken = match[1];
    request.authUser = await this.verifier.verify(accessToken);
    request.accessToken = accessToken;
    return true;
  }
}
