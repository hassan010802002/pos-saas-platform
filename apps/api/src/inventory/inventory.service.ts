import {
  Inject,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';
import {
  decodeMovementCursor,
  decodeStockCursor,
  encodeMovementCursor,
  encodeStockCursor,
} from './inventory-cursor';
import type { CreateInventoryMovementDto } from './dto/create-inventory-movement.dto';
import type { CreateInventoryTransferDto } from './dto/create-inventory-transfer.dto';
import type { CreateInventoryAdjustmentRequestDto } from './dto/create-inventory-adjustment-request.dto';
import type { ReviewInventoryOperationDto } from './dto/review-inventory-operation.dto';
import type { CreateInventoryCountSessionDto } from './dto/create-inventory-count-session.dto';
import type { UpdateInventoryCountLineDto } from './dto/update-inventory-count-line.dto';
import type { InventoryQueryDto } from './dto/inventory-query.dto';
import type { UpdateReorderLevelDto } from './dto/update-reorder-level.dto';
import type { InventoryQuantityChange } from './inventory.types';

/** One row of the stock-scope listing produced by `list_inventory_stock_scopes`. */
interface StockScopeRow {
  scope_key: string;
  balance_id: string | null;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  product_sku: string | null;
  product_barcode: string | null;
  variant_name: string | null;
  variant_sku: string | null;
  variant_barcode: string | null;
  unit_code: string;
  quantity_on_hand: number | string | null;
  reorder_level: number | string | null;
  last_movement_at: string | null;
  low_stock: boolean;
}

/** Shape returned by the `create_inventory_count_session` RPC. */
interface CountSessionRpcResult {
  id?: string;
  session_id?: string;
  line_count?: number | string;
  [key: string]: unknown;
}

/**
 * Escapes the LIKE metacharacters so a user-supplied search term is matched
 * literally. The database applies the pattern with `\` as the escape
 * character, which is PostgreSQL's default.
 */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Upper bound for a single CSV export. The export walks every page of the
 * result set; this ceiling exists so a pathological filter cannot exhaust
 * memory. When it is reached the request fails loudly instead of returning a
 * silently truncated file.
 */
const MAX_MOVEMENT_EXPORT_ROWS = 50_000;

function hasAtMostThreeDecimalPlaces(value: number): boolean {
  const scaled = value * 1000;
  const nearestInteger = Math.round(scaled);
  // Allow only floating-point representation noise, not a real fourth decimal place.
  const tolerance = Math.max(1, Math.abs(scaled)) * Number.EPSILON * 4;
  return Math.abs(scaled - nearestInteger) <= tolerance;
}

export function toInventoryQuantityChange(
  dto: Pick<CreateInventoryMovementDto, 'movementType' | 'direction' | 'quantity'>,
): InventoryQuantityChange {
  if (
    !Number.isFinite(dto.quantity) ||
    dto.quantity <= 0 ||
    dto.quantity > 1_000_000_000 ||
    !hasAtMostThreeDecimalPlaces(dto.quantity)
  ) {
    throw new BadRequestException('الكمية يجب أن تكون أكبر من صفر وبحد أقصى 3 خانات عشرية.');
  }

  switch (dto.movementType) {
    case 'opening_balance':
    case 'receipt':
    case 'return':
      if (dto.direction !== undefined)
        throw new BadRequestException('لا يمكن تحديد اتجاه يدوي لهذا النوع من الحركة.');
      return { movementType: dto.movementType, quantityDelta: dto.quantity };
    case 'adjustment':
      if (dto.direction !== 'in' && dto.direction !== 'out') {
        throw new BadRequestException('حدد ما إذا كانت التسوية إضافة أم صرفًا.');
      }
      return {
        movementType: dto.direction === 'in' ? 'adjustment_in' : 'adjustment_out',
        quantityDelta: dto.direction === 'in' ? dto.quantity : -dto.quantity,
      };
    case 'waste':
      if (dto.direction !== undefined)
        throw new BadRequestException('حركة الهالك تُخصم من الرصيد تلقائيًا.');
      return { movementType: 'waste', quantityDelta: -dto.quantity };
    default: {
      const exhaustive: never = dto.movementType;
      throw new BadRequestException(`نوع حركة غير مدعوم: ${String(exhaustive)}`);
    }
  }
}

@Injectable()
export class InventoryService {
  constructor(
    @Inject(SupabaseUserClientFactory) private readonly clients: SupabaseUserClientFactory,
  ) {}

  private throwDatabaseError(error: { code?: string; message?: string }): never {
    if (error.code === '23505') {
      throw new ConflictException('الحركة مكررة أو تم استخدام مفتاح العملية مسبقًا.');
    }
    if (error.code === '23514' || error.code === '40001') {
      throw new ConflictException(
        error.code === '40001'
          ? 'تغير المخزون أو كتالوج الأصناف بعد إنشاء لقطة الجرد. ابدأ جلسة جرد جديدة.'
          : 'لا يمكن تنفيذ الحركة: راجع الرصيد المتاح وحالة المنتج وتتبع المخزون.',
      );
    }
    if (error.code === '54000')
      throw new BadRequestException('تجاوزت العملية الحد الأقصى المسموح به من البنود.');
    if (
      error.code === '23503' ||
      error.code === '23502' ||
      error.code === '22P02' ||
      error.code === '22023'
    ) {
      throw new BadRequestException('بيانات حركة المخزون غير صحيحة أو تشير إلى سجل غير متاح.');
    }
    if (error.code === '42501') {
      throw new ForbiddenException('ليس لديك صلاحية تنفيذ حركة مخزون على هذا الفرع.');
    }
    throw new InternalServerErrorException('تعذر إتمام عملية المخزون.');
  }

  async listBranches(tenantId: string, accessToken: string) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase
      .from('branches')
      .select('id,code,name,is_active')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name', { ascending: true })
      .limit(200);

    if (error) this.throwDatabaseError(error);
    return data ?? [];
  }

  private async assertBranchAccess(
    supabase: ReturnType<SupabaseUserClientFactory['create']>,
    tenantId: string,
    branchId: string,
  ): Promise<void> {
    const { data, error } = await supabase
      .from('branches')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('id', branchId)
      .maybeSingle();
    if (error) this.throwDatabaseError(error);
    if (!data) throw new ForbiddenException('ليس لديك صلاحية الوصول إلى هذا الفرع.');
  }

  async listStock(tenantId: string, accessToken: string, filters: InventoryQueryDto) {
    const supabase = this.clients.create(accessToken);
    await this.assertBranchAccess(supabase, tenantId, filters.branchId);
    const pageSize = Math.min(filters.limit ?? 50, 100);
    const search = filters.search?.trim() ?? '';
    const lowStockOnly = filters.lowStockOnly ?? false;
    const productId = filters.productId ?? null;

    const scope = {
      tenantId,
      branchId: filters.branchId,
      vertical: filters.vertical,
      productId,
      search,
      lowStockOnly,
    };

    const cursorKey = filters.cursor ? decodeStockCursor(filters.cursor, scope).scopeKey : null;

    // The database produces the paged and filtered row set. Filtering after
    // the page was taken - as an application-side filter would - yields empty
    // pages that still advertise more results, and cursors that skip rows.
    const { data, error } = await supabase.rpc('list_inventory_stock_scopes', {
      p_tenant_id: tenantId,
      p_branch_id: filters.branchId,
      p_vertical: filters.vertical,
      p_product_id: productId,
      p_search: search === '' ? null : escapeLikePattern(search),
      p_low_stock_only: lowStockOnly,
      p_limit: pageSize + 1,
      p_cursor_key: cursorKey,
    });

    if (error) this.throwDatabaseError(error);

    const rows = (data ?? []) as unknown as StockScopeRow[];
    const hasMore = rows.length > pageSize;
    const page = hasMore ? rows.slice(0, pageSize) : rows;
    const last = page.at(-1);

    const items = page.map((row) => ({
      productId: row.product_id,
      variantId: row.variant_id ?? null,
      name: row.variant_name ? `${row.product_name} — ${row.variant_name}` : row.product_name,
      sku: row.variant_sku ?? row.product_sku,
      barcode: row.variant_barcode ?? row.product_barcode,
      unitCode: row.unit_code,
      balanceId: row.balance_id ?? null,
      quantityOnHand: Number(row.quantity_on_hand ?? 0),
      reorderLevel: Number(row.reorder_level ?? 0),
      lastMovementAt: row.last_movement_at ?? null,
      lowStock: Boolean(row.low_stock),
    }));

    return {
      branchId: filters.branchId,
      vertical: filters.vertical,
      items,
      nextCursor:
        hasMore && last ? encodeStockCursor({ scopeKey: last.scope_key, ...scope }) : null,
      hasMore,
      pageSize,
    };
  }

  async listMovements(tenantId: string, accessToken: string, filters: InventoryQueryDto) {
    const supabase = this.clients.create(accessToken);
    await this.assertBranchAccess(supabase, tenantId, filters.branchId);
    const pageSize = Math.min(filters.limit ?? 30, 100);
    let query = supabase
      .from('inventory_stock_movements')
      .select(
        'id,branch_id,vertical,product_id,variant_id,movement_type,quantity_delta,notes,created_by,created_at,product:catalog_products!inventory_stock_movements_product_scope_fk(name,sku),variant:catalog_product_variants!inventory_stock_movements_variant_product_scope_fk(name)',
      )
      .eq('tenant_id', tenantId)
      .eq('branch_id', filters.branchId)
      .eq('vertical', filters.vertical)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(pageSize + 1);

    if (filters.productId) query = query.eq('product_id', filters.productId);
    if (filters.cursor) {
      // The cursor is bound to the scope it was produced for, so it cannot be
      // replayed against another tenant, branch, vertical or product filter.
      const cursor = decodeMovementCursor(filters.cursor, {
        tenantId,
        branchId: filters.branchId,
        vertical: filters.vertical,
        productId: filters.productId ?? null,
      });
      query = query.or(
        `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
      );
    }

    const { data, error } = await query;
    if (error) this.throwDatabaseError(error);
    const rows = data ?? [];
    const hasMore = rows.length > pageSize;
    const items = hasMore ? rows.slice(0, pageSize) : rows;
    const last = items.at(-1);
    const nextCursor =
      hasMore && last
        ? encodeMovementCursor({
            createdAt: last.created_at,
            id: last.id,
            tenantId,
            branchId: filters.branchId,
            vertical: filters.vertical,
            productId: filters.productId ?? null,
          })
        : null;
    return { items, nextCursor, hasMore, pageSize };
  }

  async updateReorderLevel(
    tenantId: string,
    balanceId: string,
    accessToken: string,
    dto: UpdateReorderLevelDto,
  ) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase
      .from('inventory_stock_balances')
      .update({ reorder_level: dto.reorderLevel })
      .eq('tenant_id', tenantId)
      .eq('id', balanceId)
      .select('id,branch_id,product_id,variant_id,reorder_level,updated_at')
      .maybeSingle();

    if (error) this.throwDatabaseError(error);
    if (!data) {
      throw new BadRequestException(
        'لم يتم العثور على رصيد المخزون أو ليس لديك صلاحية تعديل حد التنبيه.',
      );
    }
    return data;
  }

  async createMovement(tenantId: string, accessToken: string, dto: CreateInventoryMovementDto) {
    if (!UUID_PATTERN.test(dto.idempotencyKey)) {
      throw new BadRequestException('مفتاح العملية غير صالح. أعد المحاولة.');
    }
    if (dto.movementType === 'adjustment') {
      throw new BadRequestException(
        'التسويات اليدوية أصبحت طلبات اعتماد. استخدم مسار طلب التسوية.',
      );
    }
    const change = toInventoryQuantityChange(dto);
    const supabase = this.clients.create(accessToken);
    const payload = {
      tenant_id: tenantId,
      branch_id: dto.branchId,
      vertical: dto.vertical,
      product_id: dto.productId,
      variant_id: dto.variantId ?? null,
      movement_type: change.movementType,
      quantity_delta: change.quantityDelta,
      idempotency_key: dto.idempotencyKey,
      notes: dto.notes ?? null,
    };

    const { data, error } = await supabase
      .from('inventory_stock_movements')
      .insert(payload)
      .select(
        'id,branch_id,vertical,product_id,variant_id,movement_type,quantity_delta,notes,created_by,created_at',
      )
      .single();

    if (!error) return { ...data, replayed: false };

    if (error.code === '23505') {
      const { data: existing, error: lookupError } = await supabase
        .from('inventory_stock_movements')
        .select(
          'id,branch_id,vertical,product_id,variant_id,movement_type,quantity_delta,notes,created_by,created_at',
        )
        .eq('tenant_id', tenantId)
        .eq('idempotency_key', dto.idempotencyKey)
        .maybeSingle();

      if (lookupError) this.throwDatabaseError(lookupError);
      if (existing) {
        const sameOperation =
          existing.branch_id === payload.branch_id &&
          existing.vertical === payload.vertical &&
          existing.product_id === payload.product_id &&
          existing.variant_id === payload.variant_id &&
          existing.movement_type === payload.movement_type &&
          Number(existing.quantity_delta) === payload.quantity_delta &&
          existing.notes === payload.notes;
        if (!sameOperation) {
          throw new ConflictException('مفتاح العملية سبق استخدامه لعملية مختلفة.');
        }
        return { ...existing, replayed: true };
      }
    }

    this.throwDatabaseError(error);
  }

  private async callInventoryRpc<T>(
    accessToken: string,
    name: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase.rpc(name, args);
    if (error) this.throwDatabaseError(error);
    return data as T;
  }

  private pageParams(page = 1, pageSize = 20) {
    const safePage = Math.max(1, Math.floor(page));
    const safeSize = Math.min(100, Math.max(1, Math.floor(pageSize)));
    return {
      page: safePage,
      pageSize: safeSize,
      from: (safePage - 1) * safeSize,
      to: safePage * safeSize - 1,
    };
  }

  async createTransfer(tenantId: string, accessToken: string, dto: CreateInventoryTransferDto) {
    if (!UUID_PATTERN.test(dto.idempotencyKey))
      throw new BadRequestException('مفتاح العملية غير صالح.');
    return this.callInventoryRpc(accessToken, 'create_inventory_stock_transfer', {
      p_tenant_id: tenantId,
      p_from_branch_id: dto.fromBranchId,
      p_to_branch_id: dto.toBranchId,
      p_vertical: dto.vertical,
      p_product_id: dto.productId,
      p_variant_id: dto.variantId ?? null,
      p_quantity: dto.quantity,
      p_idempotency_key: dto.idempotencyKey,
      p_notes: dto.notes ?? null,
    });
  }

  async listTransfers(
    tenantId: string,
    accessToken: string,
    filters: InventoryQueryDto & { page?: number; pageSize?: number },
  ) {
    const supabase = this.clients.create(accessToken);
    await this.assertBranchAccess(supabase, tenantId, filters.branchId);
    const page = this.pageParams(filters.page, filters.pageSize);
    const { data, error, count } = await supabase
      .from('inventory_stock_transfers')
      .select(
        'id,from_branch_id,to_branch_id,quantity,notes,created_at,product:catalog_products!inventory_stock_transfers_product_scope_fk(name,sku),variant:catalog_product_variants!inventory_stock_transfers_variant_product_scope_fk(name),from_branch:branches!inventory_stock_transfers_source_branch_scope_fk(name,code),to_branch:branches!inventory_stock_transfers_destination_branch_scope_fk(name,code)',
        { count: 'exact' },
      )
      .eq('tenant_id', tenantId)
      .eq('vertical', filters.vertical)
      .or(`from_branch_id.eq.${filters.branchId},to_branch_id.eq.${filters.branchId}`)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(page.from, page.to);
    if (error) this.throwDatabaseError(error);
    const total = count ?? data?.length ?? 0;
    return {
      items: data ?? [],
      page: page.page,
      pageSize: page.pageSize,
      total,
      hasMore: page.from + (data?.length ?? 0) < total,
    };
  }

  async createAdjustmentRequest(
    tenantId: string,
    accessToken: string,
    dto: CreateInventoryAdjustmentRequestDto,
  ) {
    if (!UUID_PATTERN.test(dto.idempotencyKey))
      throw new BadRequestException('مفتاح العملية غير صالح.');
    return this.callInventoryRpc(accessToken, 'request_inventory_adjustment', {
      p_tenant_id: tenantId,
      p_branch_id: dto.branchId,
      p_vertical: dto.vertical,
      p_product_id: dto.productId,
      p_variant_id: dto.variantId ?? null,
      p_quantity_delta: dto.direction === 'in' ? dto.quantity : -dto.quantity,
      p_reason: dto.reason,
      p_idempotency_key: dto.idempotencyKey,
    });
  }

  async reviewAdjustment(accessToken: string, requestId: string, dto: ReviewInventoryOperationDto) {
    return this.callInventoryRpc(accessToken, 'review_inventory_adjustment', {
      p_request_id: requestId,
      p_decision: dto.decision,
      p_review_note: dto.reviewNote ?? null,
    });
  }

  async listAdjustmentRequests(
    tenantId: string,
    accessToken: string,
    filters: InventoryQueryDto & { page?: number; pageSize?: number; status?: string },
  ) {
    const supabase = this.clients.create(accessToken);
    await this.assertBranchAccess(supabase, tenantId, filters.branchId);
    const page = this.pageParams(filters.page, filters.pageSize);
    let query = supabase
      .from('inventory_adjustment_requests')
      .select(
        'id,branch_id,requested_by,vertical,product_id,variant_id,quantity_delta,reason,status,created_at,product:catalog_products!inventory_adjustment_requests_product_scope_fk(name,sku),variant:catalog_product_variants!inventory_adjustment_requests_variant_product_scope_fk(name)',
        { count: 'exact' },
      )
      .eq('tenant_id', tenantId)
      .eq('branch_id', filters.branchId)
      .eq('vertical', filters.vertical)
      .order('created_at', { ascending: false })
      .range(page.from, page.to);
    if (filters.status) query = query.eq('status', filters.status);
    const { data, error, count } = await query;
    if (error) this.throwDatabaseError(error);
    const total = count ?? data?.length ?? 0;
    return {
      items: data ?? [],
      page: page.page,
      pageSize: page.pageSize,
      total,
      hasMore: page.from + (data?.length ?? 0) < total,
    };
  }

  async createCountSession(
    tenantId: string,
    accessToken: string,
    dto: CreateInventoryCountSessionDto,
  ) {
    if (!UUID_PATTERN.test(dto.idempotencyKey))
      throw new BadRequestException('مفتاح العملية غير صالح.');
    const result = await this.callInventoryRpc<CountSessionRpcResult>(
      accessToken,
      'create_inventory_count_session',
      {
        p_tenant_id: tenantId,
        p_branch_id: dto.branchId,
        p_vertical: dto.vertical,
        p_idempotency_key: dto.idempotencyKey,
        p_notes: dto.notes ?? null,
      },
    );
    return { ...result, lineCount: Number(result.line_count ?? 0), countedLineCount: 0 };
  }

  async listCountSessions(
    tenantId: string,
    accessToken: string,
    filters: InventoryQueryDto & { page?: number; pageSize?: number },
  ) {
    const supabase = this.clients.create(accessToken);
    await this.assertBranchAccess(supabase, tenantId, filters.branchId);
    const page = this.pageParams(filters.page, filters.pageSize);
    const { data, error, count } = await supabase
      .from('inventory_count_sessions')
      .select('id,branch_id,status,snapshot_at,notes,review_note,created_at,submitted_at', {
        count: 'exact',
      })
      .eq('tenant_id', tenantId)
      .eq('branch_id', filters.branchId)
      .eq('vertical', filters.vertical)
      .order('created_at', { ascending: false })
      .range(page.from, page.to);
    if (error) this.throwDatabaseError(error);

    const sessions = (data ?? []) as Array<Record<string, unknown>>;
    const sessionIds = sessions.map((row) => row.id as string);

    // Line totals are aggregated in the database. Embedding the lines would
    // make the payload grow with the size of the branch, not the page size.
    const totalsBySession = new Map<string, { lineCount: number; countedLineCount: number }>();
    if (sessionIds.length > 0) {
      const { data: totals, error: totalsError } = await supabase.rpc(
        'inventory_count_session_line_totals',
        { p_session_ids: sessionIds },
      );
      if (totalsError) this.throwDatabaseError(totalsError);
      for (const row of (totals ?? []) as Array<{
        session_id: string;
        line_count: number | string;
        counted_line_count: number | string;
      }>) {
        totalsBySession.set(row.session_id, {
          lineCount: Number(row.line_count ?? 0),
          countedLineCount: Number(row.counted_line_count ?? 0),
        });
      }
    }

    const items = sessions.map((row) => {
      const totals = totalsBySession.get(row.id as string);
      return {
        ...row,
        lineCount: totals?.lineCount ?? 0,
        countedLineCount: totals?.countedLineCount ?? 0,
      };
    });
    const total = count ?? items.length;
    return {
      items,
      page: page.page,
      pageSize: page.pageSize,
      total,
      hasMore: page.from + items.length < total,
    };
  }

  async getCountLines(tenantId: string, accessToken: string, sessionId: string) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase
      .from('inventory_count_lines')
      .select(
        'id,product_id,variant_id,snapshot_quantity,counted_quantity,notes,product:catalog_products!inventory_count_lines_product_scope_fk(name,sku,unit_code),variant:catalog_product_variants!inventory_count_lines_variant_product_scope_fk(name),session:inventory_count_sessions!inventory_count_lines_session_scope_fk(branch_id,tenant_id)',
      )
      .eq('tenant_id', tenantId)
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });
    if (error) this.throwDatabaseError(error);
    return (data ?? []).map((line: Record<string, unknown>) => {
      const { session: _session, ...rest } = line;
      return rest;
    });
  }

  async setCountLine(
    accessToken: string,
    sessionId: string,
    lineId: string,
    dto: UpdateInventoryCountLineDto,
  ) {
    return this.callInventoryRpc(accessToken, 'set_inventory_count_line', {
      p_session_id: sessionId,
      p_line_id: lineId,
      p_counted_quantity: dto.countedQuantity,
      p_notes: dto.notes ?? null,
    });
  }

  async submitCountSession(accessToken: string, sessionId: string) {
    return this.callInventoryRpc(accessToken, 'submit_inventory_count_session', {
      p_session_id: sessionId,
    });
  }

  async reviewCountSession(
    accessToken: string,
    sessionId: string,
    dto: ReviewInventoryOperationDto,
  ) {
    return this.callInventoryRpc(accessToken, 'review_inventory_count_session', {
      p_session_id: sessionId,
      p_decision: dto.decision,
      p_review_note: dto.reviewNote ?? null,
    });
  }

  async listAuditEvents(
    tenantId: string,
    accessToken: string,
    filters: InventoryQueryDto & { page?: number; pageSize?: number },
  ) {
    const supabase = this.clients.create(accessToken);
    await this.assertBranchAccess(supabase, tenantId, filters.branchId);
    const page = this.pageParams(filters.page, filters.pageSize);
    const { data, error, count } = await supabase
      .from('inventory_audit_events')
      .select('id,action,entity_type,entity_id,metadata,created_at', { count: 'exact' })
      .eq('tenant_id', tenantId)
      .eq('branch_id', filters.branchId)
      .order('created_at', { ascending: false })
      .range(page.from, page.to);
    if (error) this.throwDatabaseError(error);
    const total = count ?? data?.length ?? 0;
    return {
      items: data ?? [],
      page: page.page,
      pageSize: page.pageSize,
      total,
      hasMore: page.from + (data?.length ?? 0) < total,
    };
  }

  async exportMovements(
    tenantId: string,
    accessToken: string,
    filters: InventoryQueryDto,
  ): Promise<string> {
    // The export previously read a single page of 100 movements and returned
    // it, silently dropping everything beyond the first page. It now walks the
    // whole cursor-paginated result set.
    const rows: Array<Record<string, unknown>> = [];
    let cursor: string | undefined;
    const pageSize = 500;

    for (;;) {
      const page = await this.listMovements(tenantId, accessToken, {
        ...filters,
        limit: pageSize,
        cursor,
      });
      for (const item of page.items) {
        rows.push(item as unknown as Record<string, unknown>);
      }
      if (!page.hasMore || !page.nextCursor) break;
      cursor = page.nextCursor;
      if (rows.length >= MAX_MOVEMENT_EXPORT_ROWS) {
        throw new PayloadTooLargeException(
          `تم تجاوز الحد الأقصى للتصدير (${MAX_MOVEMENT_EXPORT_ROWS} حركة). يرجى تضييق نطاق التصفية أو استخدام التصفح بالصفحات.`,
        );
      }
    }

    const columns = [
      'id',
      'branch_id',
      'vertical',
      'product_id',
      'variant_id',
      'movement_type',
      'quantity_delta',
      'notes',
      'created_at',
    ];
    const quote = (value: unknown, column: string) => {
      let text = String(value ?? '');
      if (column === 'notes' && /^[\s]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    return (
      '\uFEFF' +
      [
        columns.join(','),
        ...rows.map((row) => columns.map((column) => quote(row[column], column)).join(',')),
      ].join('\r\n')
    );
  }
}
