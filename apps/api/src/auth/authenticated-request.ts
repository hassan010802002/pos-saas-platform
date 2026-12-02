import type { Request } from 'express';
import type { AuthenticatedUser } from './authenticated-user';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
  accessToken?: string;
}
