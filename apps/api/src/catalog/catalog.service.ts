import {
  Inject,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';
import type { ProductCursor } from './catalog.types';
import type { CreateCategoryDto } from './dto/create-category.dto';
import type { UpdateCategoryDto } from './dto/update-category.dto';
import type { CreateProductDto } from './dto/create-product.dto';
import type { UpdateProductDto } from './dto/update-product.dto';
import type { CreateProductVariantDto } from './dto/create-product-variant.dto';
import type { ListCatalogDto } from './dto/list-catalog.dto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIMESTAMPTZ_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export function decodeCatalogCursor(
  value: string,
  scope: Pick<ProductCursor, 'tenantId' | 'vertical' | 'search' | 'includeInactive'>,
): ProductCursor {
  try {
    const parsed = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    ) as Partial<ProductCursor>;
    if (
      typeof parsed.createdAt !== 'string' ||
      !TIMESTAMPTZ_PATTERN.test(parsed.createdAt) ||
      !Number.isFinite(Date.parse(parsed.createdAt)) ||
      typeof parsed.id !== 'string' ||
      !UUID_PATTERN.test(parsed.id) ||
      parsed.tenantId !== scope.tenantId ||
      parsed.vertical !== scope.vertical ||
      parsed.search !== scope.search ||
      parsed.includeInactive !== scope.includeInactive
    ) {
      throw new Error('Invalid or mismatched cursor payload');
    }
    return {
      createdAt: parsed.createdAt,
      id: parsed.id,
      tenantId: scope.tenantId,
      vertical: scope.vertical,
      search: scope.search,
      includeInactive: scope.includeInactive,
    };
  } catch {
    throw new BadRequestException(
      'The catalog cursor is invalid for these filters. Refresh the product list and try again.',
    );
  }
}

export function encodeCatalogCursor(cursor: ProductCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

@Injectable()
export class CatalogService {
  constructor(
    @Inject(SupabaseUserClientFactory) private readonly clients: SupabaseUserClientFactory,
  ) {}

  private throwDatabaseError(error: { code?: string; message?: string }): never {
    if (error.code === '23505' || error.code === '23P01') {
      throw new ConflictException(
        'A category, product, SKU, or barcode with this identifier already exists.',
      );
    }
    if (
      error.code === '23503' ||
      error.code === '23514' ||
      error.code === '23502' ||
      error.code === '22P02' ||
      error.code === '22023'
    ) {
      throw new BadRequestException(
        'The catalog data is invalid or references an unavailable record.',
      );
    }
    if (error.code === '42501') {
      throw new ForbiddenException('You do not have permission to manage this catalog.');
    }
    throw new InternalServerErrorException('The catalog operation could not be completed.');
  }

  async listCategories(tenantId: string, accessToken: string, filters: ListCatalogDto) {
    const supabase = this.clients.create(accessToken);
    const limit = filters.limit ?? 50;
    const page = filters.page ?? 1;
    const from = (page - 1) * limit;
    let query = supabase
      .from('catalog_categories')
      .select(
        'id,tenant_id,vertical,parent_id,name,slug,description,sort_order,is_active,created_at,updated_at',
        { count: 'exact' },
      )
      .eq('tenant_id', tenantId)
      .eq('vertical', filters.vertical)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + limit - 1);

    if (!filters.includeInactive) query = query.eq('is_active', true);
    if (filters.search) {
      const safeSearch = filters.search.replace(/[\\%_]/g, '\\$&');
      query = query.ilike('name', `%${safeSearch}%`);
    }

    const { data, error, count } = await query;
    if (error) this.throwDatabaseError(error);
    return {
      items: data ?? [],
      total: count ?? 0,
      page,
      pageSize: limit,
      totalPages: Math.ceil((count ?? 0) / limit),
    };
  }

  async createCategory(tenantId: string, accessToken: string, dto: CreateCategoryDto) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase
      .from('catalog_categories')
      .insert({
        tenant_id: tenantId,
        vertical: dto.vertical,
        parent_id: dto.parentId ?? null,
        name: dto.name,
        slug: dto.slug,
        description: dto.description ?? null,
        sort_order: dto.sortOrder ?? 0,
      })
      .select('*')
      .single();

    if (error) this.throwDatabaseError(error);
    return data;
  }

  async updateCategory(
    tenantId: string,
    categoryId: string,
    accessToken: string,
    dto: UpdateCategoryDto,
  ) {
    const supabase = this.clients.create(accessToken);

    const patch: Record<string, unknown> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.slug !== undefined) patch.slug = dto.slug;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.parentId !== undefined) patch.parent_id = dto.parentId;
    if (dto.sortOrder !== undefined) patch.sort_order = dto.sortOrder;
    if (dto.isActive !== undefined) patch.is_active = dto.isActive;
    if (Object.keys(patch).length === 0)
      throw new BadRequestException('At least one category field must be supplied.');

    const { data, error } = await supabase
      .from('catalog_categories')
      .update(patch)
      .eq('tenant_id', tenantId)
      .eq('id', categoryId)
      .select('*')
      .maybeSingle();

    if (error) this.throwDatabaseError(error);
    if (!data) throw new NotFoundException('Category not found.');
    return data;
  }

  async listProducts(tenantId: string, accessToken: string, filters: ListCatalogDto) {
    const supabase = this.clients.create(accessToken);
    const limit = filters.limit ?? 50;
    let query = supabase
      .from('catalog_products')
      .select(
        `
        id,tenant_id,vertical,name,description,sku,barcode,unit_code,
        track_inventory,is_active,created_at,updated_at,
        catalog_product_variants(id,name,sku,barcode,attributes,sort_order,is_active),
        catalog_product_categories(category:catalog_categories(id,name,slug))
      `,
      )
      .eq('tenant_id', tenantId)
      .eq('vertical', filters.vertical)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);

    if (!filters.includeInactive) query = query.eq('is_active', true);
    if (filters.search) {
      const safeSearch = filters.search.replace(/[\\%_]/g, '\\$&');
      query = query.ilike('name', `%${safeSearch}%`);
    }
    if (filters.cursor) {
      const cursor = decodeCatalogCursor(filters.cursor, {
        tenantId,
        vertical: filters.vertical,
        search: filters.search?.trim() ?? '',
        includeInactive: filters.includeInactive ?? false,
      });
      query = query.or(
        `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
      );
    }

    const { data, error } = await query;
    if (error) this.throwDatabaseError(error);
    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1) as { created_at?: string; id?: string } | undefined;
    const nextCursor =
      hasMore && last?.created_at && last.id
        ? encodeCatalogCursor({
            createdAt: last.created_at,
            id: last.id,
            tenantId,
            vertical: filters.vertical,
            search: filters.search?.trim() ?? '',
            includeInactive: filters.includeInactive ?? false,
          })
        : null;

    return { items, nextCursor };
  }

  async createProduct(tenantId: string, accessToken: string, dto: CreateProductDto) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase.rpc('create_catalog_product_with_categories', {
      p_tenant_id: tenantId,
      p_vertical: dto.vertical,
      p_name: dto.name,
      p_description: dto.description ?? null,
      p_sku: dto.sku ?? null,
      p_barcode: dto.barcode ?? null,
      p_unit_code: dto.unitCode ?? 'pcs',
      p_track_inventory: dto.trackInventory ?? true,
      p_category_ids: dto.categoryIds ?? [],
    });

    if (error) this.throwDatabaseError(error);
    const product = Array.isArray(data) ? data[0] : data;
    if (!product || typeof product !== 'object' || !('id' in product)) {
      throw new InternalServerErrorException('Product creation returned an invalid result.');
    }
    return product;
  }

  async updateProduct(
    tenantId: string,
    productId: string,
    accessToken: string,
    dto: UpdateProductDto,
  ) {
    const supabase = this.clients.create(accessToken);

    if (dto.categoryIds !== undefined) {
      const { data: current, error: currentError } = await supabase
        .from('catalog_products')
        .select('id,vertical,name,description,sku,barcode,unit_code,track_inventory,is_active')
        .eq('tenant_id', tenantId)
        .eq('id', productId)
        .maybeSingle();
      if (currentError) this.throwDatabaseError(currentError);
      if (!current) throw new NotFoundException('Product not found.');

      const { data, error } = await supabase.rpc('update_catalog_product_with_categories', {
        p_tenant_id: tenantId,
        p_product_id: productId,
        p_vertical: current.vertical,
        p_name: dto.name ?? current.name,
        p_description: dto.description !== undefined ? dto.description : current.description,
        p_sku: dto.sku !== undefined ? dto.sku : current.sku,
        p_barcode: dto.barcode !== undefined ? dto.barcode : current.barcode,
        p_unit_code: dto.unitCode ?? current.unit_code,
        p_track_inventory: dto.trackInventory ?? current.track_inventory,
        p_is_active: dto.isActive ?? current.is_active,
        p_category_ids: dto.categoryIds,
      });
      if (error) this.throwDatabaseError(error);
      const product = Array.isArray(data) ? data[0] : data;
      if (!product || typeof product !== 'object' || !('id' in product)) {
        throw new InternalServerErrorException('Product update returned an invalid result.');
      }
      return product;
    }

    const patch: Record<string, unknown> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.sku !== undefined) patch.sku = dto.sku;
    if (dto.barcode !== undefined) patch.barcode = dto.barcode;
    if (dto.unitCode !== undefined) patch.unit_code = dto.unitCode;
    if (dto.trackInventory !== undefined) patch.track_inventory = dto.trackInventory;
    if (dto.isActive !== undefined) patch.is_active = dto.isActive;
    if (Object.keys(patch).length === 0)
      throw new BadRequestException('At least one product field must be supplied.');

    const { data, error } = await supabase
      .from('catalog_products')
      .update(patch)
      .eq('tenant_id', tenantId)
      .eq('id', productId)
      .select('*')
      .maybeSingle();

    if (error) this.throwDatabaseError(error);
    if (!data) throw new NotFoundException('Product not found.');
    return data;
  }

  async createVariant(
    tenantId: string,
    productId: string,
    accessToken: string,
    dto: CreateProductVariantDto,
  ) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase
      .from('catalog_product_variants')
      .insert({
        tenant_id: tenantId,
        product_id: productId,
        name: dto.name,
        sku: dto.sku ?? null,
        barcode: dto.barcode ?? null,
        attributes: dto.attributes ?? {},
        sort_order: dto.sortOrder ?? 0,
      })
      .select('*')
      .single();

    if (error) this.throwDatabaseError(error);
    return data;
  }
}
