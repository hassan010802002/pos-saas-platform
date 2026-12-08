import { Inject, Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
// DTO classes are imported as values on purpose: with `isolatedModules` a
// type-only import is elided from the emitted JavaScript, and
// `emitDecoratorMetadata` then serialises the `@Body()` parameter type as
// `Function` instead of the DTO class. The global ValidationPipe would
// validate against that non-DTO metatype and reject every payload with
// "an unknown value was passed to the validate function".
import { CreateTenantDto } from './dto/create-tenant.dto';
import { TenantsService } from './tenants.service';

@ApiTags('Tenants')
@ApiBearerAuth()
@Controller({ path: 'tenants', version: '1' })
export class TenantsController {
  constructor(@Inject(TenantsService) private readonly tenants: TenantsService) {}

  @Get()
  listMine(@CurrentUser() user: AuthenticatedUser, @Req() request: AuthenticatedRequest) {
    return this.tenants.listForUser(user.id, request.accessToken!);
  }

  @Post()
  @ApiCreatedResponse({
    description: 'Tenant, owner membership, and first branch created atomically.',
  })
  create(@Body() dto: CreateTenantDto, @Req() request: AuthenticatedRequest) {
    return this.tenants.createForUser(dto, request.accessToken!);
  }
}
