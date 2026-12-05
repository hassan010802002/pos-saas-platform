import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';
import type { CreateInventoryMovementDto } from './dto/create-inventory-movement.dto';
import type { InventoryQueryDto } from './dto/inventory-query.dto';
import type { UpdateReorderLevelDto } from './dto/update-reorder-level.dto';
import type { InventoryQuantityChange } from './inventory.types';

interface InventoryVariantRow {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  is_active: boolean;
}

interface InventoryProductRow {
  id: string;
  vertical: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  unit_code: string;
  track_inventory: boolean;
  is_active: boolean;
  catalog_product_variants: InventoryVariantRow[] | null;
}

interface InventoryBalanceRow {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity_on_hand: number | string;
  reorder_level: number | string;
  last_movement_at: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  constructor(private readonly clients: SupabaseUserClientFactory) {}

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
    let productQuery = supabase
      .from('catalog_products')
      .select(
        'id,vertical,name,sku,barcode,unit_code,track_inventory,is_active,catalog_product_variants(id,name,sku,barcode,is_active)',
      )
      .eq('tenant_id', tenantId)
      .eq('vertical', filters.vertical)
      .eq('track_inventory', true)
      .eq('is_active', true)
      .order('id', { ascending: true })
      .limit(pageSize + 1);

    if (filters.productId) productQuery = productQuery.eq('id', filters.productId);
    if (filters.search) {
      const safeSearch = filters.search.replace(/[\\%_]/g, '\\$&');
      productQuery = productQuery.ilike('name', `%${safeSearch}%`);
    }
    if (filters.cursor) {
      if (!UUID_PATTERN.test(filters.cursor)) {
        throw new BadRequestException('مؤشر صفحة الأرصدة غير صالح.');
      }
      productQuery = productQuery.gt('id', filters.cursor);
    }

    const { data: products, error: productsError } = await productQuery;
    if (productsError) this.throwDatabaseError(productsError);

    const fetchedProducts = (products ?? []) as unknown as InventoryProductRow[];
    const hasMore = fetchedProducts.length > pageSize;
    const productRows = hasMore ? fetchedProducts.slice(0, pageSize) : fetchedProducts;
    const productIds = productRows.map((product) => product.id);
    if (productIds.length === 0) {
      return {
        branchId: filters.branchId,
        vertical: filters.vertical,
        items: [],
        nextCursor: null,
        hasMore: false,
        pageSize,
      };
    }

    const { data: balances, error: balancesError } = await supabase
      .from('inventory_stock_balances')
      .select('id,product_id,variant_id,quantity_on_hand,reorder_level,last_movement_at')
      .eq('tenant_id', tenantId)
      .eq('branch_id', filters.branchId)
      .eq('vertical', filters.vertical)
      .in('product_id', productIds);

    if (balancesError) this.throwDatabaseError(balancesError);

    const balanceRows = (balances ?? []) as unknown as InventoryBalanceRow[];
    const balanceByScope = new Map<string, InventoryBalanceRow>();
    for (const balance of balanceRows) {
      balanceByScope.set(`${balance.product_id}:${balance.variant_id ?? 'product'}`, balance);
    }

    const items = productRows.flatMap((product) => {
      const activeVariants = (product.catalog_product_variants ?? []).filter(
        (variant) => variant.is_active,
      );
      const scopes =
        activeVariants.length > 0
          ? activeVariants.map((variant) => ({
              productId: product.id,
              variantId: variant.id as string | null,
              name: `${product.name} — ${variant.name}`,
              sku: variant.sku ?? product.sku,
              barcode: variant.barcode ?? product.barcode,
              unitCode: product.unit_code,
            }))
          : [
              {
                productId: product.id,
                variantId: null,
                name: product.name,
                sku: product.sku,
                barcode: product.barcode,
                unitCode: product.unit_code,
              },
            ];

      return scopes.map((scope) => {
        const balance = balanceByScope.get(`${scope.productId}:${scope.variantId ?? 'product'}`);
        const quantityOnHand = Number(balance?.quantity_on_hand ?? 0);
        const reorderLevel = Number(balance?.reorder_level ?? 0);
        return {
          ...scope,
          balanceId: balance?.id ?? null,
          quantityOnHand,
          reorderLevel,
          lastMovementAt: balance?.last_movement_at ?? null,
          lowStock: reorderLevel > 0 && quantityOnHand <= reorderLevel,
        };
      });
    });

    const filteredItems = filters.lowStockOnly ? items.filter((item) => item.lowStock) : items;
    return {
      branchId: filters.branchId,
      vertical: filters.vertical,
      items: filteredItems,
      nextCursor: hasMore ? (productRows.at(-1)?.id ?? null) : null,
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
      let cursor: { createdAt?: string; id?: string };
      try {
        cursor = JSON.parse(decodeURIComponent(filters.cursor)) as {
          createdAt?: string;
          id?: string;
        };
      } catch {
        throw new BadRequestException('مؤشر صفحة الحركات غير صالح.');
      }
      if (!cursor.createdAt || !cursor.id || !Number.isFinite(Date.parse(cursor.createdAt))) {
        throw new BadRequestException('مؤشر صفحة الحركات غير صالح.');
      }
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
        ? encodeURIComponent(JSON.stringify({ createdAt: last.created_at, id: last.id }))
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

  async createTransfer(
    tenantId: string,
    accessToken: string,
    dto: import('./dto/create-inventory-transfer.dto').CreateInventoryTransferDto,
  ) {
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
    dto: import('./dto/create-inventory-adjustment-request.dto').CreateInventoryAdjustmentRequestDto,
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

  async reviewAdjustment(
    accessToken: string,
    requestId: string,
    dto: import('./dto/review-inventory-operation.dto').ReviewInventoryOperationDto,
  ) {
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
    dto: import('./dto/create-inventory-count-session.dto').CreateInventoryCountSessionDto,
  ) {
    if (!UUID_PATTERN.test(dto.idempotencyKey))
      throw new BadRequestException('مفتاح العملية غير صالح.');
    const result = await this.callInventoryRpc<any>(accessToken, 'create_inventory_count_session', {
      p_tenant_id: tenantId,
      p_branch_id: dto.branchId,
      p_vertical: dto.vertical,
      p_idempotency_key: dto.idempotencyKey,
      p_notes: dto.notes ?? null,
    });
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
      .select(
        'id,branch_id,status,snapshot_at,notes,review_note,created_at,submitted_at,inventory_count_lines(id,counted_quantity)',
        { count: 'exact' },
      )
      .eq('tenant_id', tenantId)
      .eq('branch_id', filters.branchId)
      .eq('vertical', filters.vertical)
      .order('created_at', { ascending: false })
      .range(page.from, page.to);
    if (error) this.throwDatabaseError(error);
    const items = (data ?? []).map((row: any) => ({
      ...row,
      lineCount: row.inventory_count_lines?.length ?? 0,
      countedLineCount: (row.inventory_count_lines ?? []).filter(
        (line: any) => line.counted_quantity !== null,
      ).length,
      inventory_count_lines: undefined,
    }));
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
    return (data ?? []).map((line: any) => {
      delete line.session;
      return line;
    });
  }

  async setCountLine(
    accessToken: string,
    sessionId: string,
    lineId: string,
    dto: import('./dto/update-inventory-count-line.dto').UpdateInventoryCountLineDto,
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
    dto: import('./dto/review-inventory-operation.dto').ReviewInventoryOperationDto,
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
    const page = await this.listMovements(tenantId, accessToken, { ...filters, limit: 100 });
    const rows = page.items;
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
        ...rows.map((row: any) => columns.map((column) => quote(row[column], column)).join(',')),
      ].join('\r\n')
    );
  }
}
