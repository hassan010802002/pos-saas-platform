import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { CreateInventoryMovementDto } from './dto/create-inventory-movement.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { InventoryService } from './inventory.service';
import { UpdateReorderLevelDto } from './dto/update-reorder-level.dto';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller({ path: 'tenants/:tenantId/inventory', version: '1' })
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('branches')
  listBranches(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inventory.listBranches(tenantId, request.accessToken!);
  }

  @Get('stock')
  listStock(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inventory.listStock(tenantId, request.accessToken!, filters);
  }

  @Get('movements')
  listMovements(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inventory.listMovements(tenantId, request.accessToken!, filters);
  }

  @Patch('balances/:balanceId/reorder-level')
  updateReorderLevel(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Param('balanceId', new ParseUUIDPipe()) balanceId: string,
    @Body() dto: UpdateReorderLevelDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inventory.updateReorderLevel(tenantId, balanceId, request.accessToken!, dto);
  }

  @Post('movements')
  @ApiCreatedResponse({
    description: 'Posts an immutable, branch-scoped inventory movement.',
  })
  createMovement(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body() dto: CreateInventoryMovementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inventory.createMovement(tenantId, request.accessToken!, dto);
  }
}
