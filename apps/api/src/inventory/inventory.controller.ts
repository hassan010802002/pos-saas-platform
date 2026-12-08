import {
  Inject,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
// DTO classes are imported as values on purpose: with `isolatedModules` a
// type-only import is elided from the emitted JavaScript, and
// `emitDecoratorMetadata` then serialises the `@Body()` / `@Query()` parameter
// type as `Function` instead of the DTO class. The global ValidationPipe would
// validate against that non-DTO metatype and reject every payload with
// "an unknown value was passed to the validate function".
import { CreateInventoryAdjustmentRequestDto } from './dto/create-inventory-adjustment-request.dto';
import { CreateInventoryCountSessionDto } from './dto/create-inventory-count-session.dto';
import { CreateInventoryMovementDto } from './dto/create-inventory-movement.dto';
import { CreateInventoryTransferDto } from './dto/create-inventory-transfer.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { ReviewInventoryOperationDto } from './dto/review-inventory-operation.dto';
import { UpdateInventoryCountLineDto } from './dto/update-inventory-count-line.dto';
import { InventoryService } from './inventory.service';
import { UpdateReorderLevelDto } from './dto/update-reorder-level.dto';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller({ path: 'tenants/:tenantId/inventory', version: '1' })
export class InventoryController {
  constructor(@Inject(InventoryService) private readonly inventory: InventoryService) {}

  @Get('branches') listBranches(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.listBranches(tenantId, req.accessToken!);
  }
  @Get('stock') listStock(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.listStock(tenantId, req.accessToken!, filters);
  }
  @Get('movements') listMovements(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.listMovements(tenantId, req.accessToken!, filters);
  }
  @Get('movements/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="inventory-movements.csv"')
  exportMovements(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.exportMovements(tenantId, req.accessToken!, filters);
  }
  @Patch('balances/:balanceId/reorder-level')
  updateReorderLevel(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Param('balanceId', new ParseUUIDPipe()) balanceId: string,
    @Body() dto: UpdateReorderLevelDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.updateReorderLevel(tenantId, balanceId, req.accessToken!, dto);
  }
  @Post('movements')
  @ApiCreatedResponse({ description: 'Posts an immutable, branch-scoped inventory movement.' })
  createMovement(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body() dto: CreateInventoryMovementDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.createMovement(tenantId, req.accessToken!, dto);
  }
  @Get('transfers') listTransfers(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.listTransfers(tenantId, req.accessToken!, filters);
  }
  @Post('transfers') createTransfer(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body() dto: CreateInventoryTransferDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.createTransfer(tenantId, req.accessToken!, dto);
  }
  @Get('count-sessions') listCountSessions(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.listCountSessions(tenantId, req.accessToken!, filters);
  }
  @Post('count-sessions') createCountSession(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body() dto: CreateInventoryCountSessionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.createCountSession(tenantId, req.accessToken!, dto);
  }
  @Get('count-sessions/:sessionId/lines') getCountLines(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.getCountLines(tenantId, req.accessToken!, sessionId);
  }
  @Patch('count-sessions/:sessionId/lines/:lineId') setCountLine(
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Param('lineId', new ParseUUIDPipe()) lineId: string,
    @Body() dto: UpdateInventoryCountLineDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.setCountLine(req.accessToken!, sessionId, lineId, dto);
  }
  @Post('count-sessions/:sessionId/submit') submitCountSession(
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.submitCountSession(req.accessToken!, sessionId);
  }
  @Post('count-sessions/:sessionId/review') reviewCountSession(
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Body() dto: ReviewInventoryOperationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.reviewCountSession(req.accessToken!, sessionId, dto);
  }
  @Get('adjustment-requests') listAdjustmentRequests(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.listAdjustmentRequests(tenantId, req.accessToken!, filters);
  }
  @Post('adjustment-requests') createAdjustmentRequest(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body() dto: CreateInventoryAdjustmentRequestDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.createAdjustmentRequest(tenantId, req.accessToken!, dto);
  }
  @Post('adjustment-requests/:requestId/review') reviewAdjustment(
    @Param('requestId', new ParseUUIDPipe()) requestId: string,
    @Body() dto: ReviewInventoryOperationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.reviewAdjustment(req.accessToken!, requestId, dto);
  }
  @Get('audit') listAuditEvents(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: InventoryQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventory.listAuditEvents(tenantId, req.accessToken!, filters);
  }
}
