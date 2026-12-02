import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from './current-user.decorator';
import type { AuthenticatedUser } from './authenticated-user';

@ApiTags('Authentication')
@ApiBearerAuth()
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  @Get('me')
  getCurrentUser(@CurrentUser() user: AuthenticatedUser) {
    return {
      id: user.id,
      email: user.email,
      sessionId: user.sessionId,
    };
  }
}
