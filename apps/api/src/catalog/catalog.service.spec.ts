import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CatalogService, decodeCatalogCursor, encodeCatalogCursor } from './catalog.service';
import type { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';

const cursor = {
  createdAt: '2026-12-02T15:00:00.123456+00:00',
  id: '6f4a8d96-7b1d-4b8f-9f25-49f51a4b6b11',
  tenantId: 'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
  vertical: 'retail' as const,
  search: 'coffee',
  includeInactive: false,
};
const cursorScope = {
  tenantId: cursor.tenantId,
  vertical: cursor.vertical,
  search: cursor.search,
  includeInactive: cursor.includeInactive,
};

describe('catalog pagination helpers', () => {
  it('round-trips a stable created_at/id cursor', () => {
    expect(decodeCatalogCursor(encodeCatalogCursor(cursor), cursorScope)).toEqual(cursor);
  });

  it('preserves PostgreSQL microsecond timestamp precision', () => {
    expect(decodeCatalogCursor(encodeCatalogCursor(cursor), cursorScope)).toEqual(cursor);
  });

  it('rejects a cursor from another tenant or filter set', () => {
    expect(() =>
      decodeCatalogCursor(encodeCatalogCursor(cursor), {
        ...cursorScope,
        tenantId: '4b1a2c3d-4e5f-4a6b-8c9d-0e1f2a3b4c5d',
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      decodeCatalogCursor(encodeCatalogCursor(cursor), {
        ...cursorScope,
        search: 'tea',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects malformed or tampered cursors', () => {
    expect(() => decodeCatalogCursor('not-a-cursor', cursorScope)).toThrow(BadRequestException);
    const tampered = Buffer.from(
      JSON.stringify({
        createdAt: '2026-12-02T15:00:00Z),id.gt.00000000-0000-4000-8000-000000000000',
        id: cursor.id,
      }),
    ).toString('base64url');
    expect(() => decodeCatalogCursor(tampered, cursorScope)).toThrow(BadRequestException);
  });
});

describe('CatalogService', () => {
  it('paginates category lists and escapes LIKE wildcard input', async () => {
    const builder: any = {};
    for (const method of ['select', 'eq', 'order', 'range', 'ilike']) {
      builder[method] = vi.fn(() => builder);
    }
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve);
    const client = { from: vi.fn(() => builder) };
    const factory = { create: vi.fn(() => client) };
    const service = new CatalogService(factory as unknown as SupabaseUserClientFactory);

    await service.listCategories('d9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a', 'caller-access-token', {
      vertical: 'restaurant',
      search: '50%_off',
    });

    expect(factory.create).toHaveBeenCalledWith('caller-access-token');
    expect(client.from).toHaveBeenCalledWith('catalog_categories');
    expect(builder.range).toHaveBeenCalledWith(0, 49);
    expect(builder.ilike).toHaveBeenCalledWith('name', '%50\\%\\_off%');
  });

  it('escapes LIKE wildcard input in product search', async () => {
    const builder: any = {};
    for (const method of ['select', 'eq', 'order', 'limit', 'ilike']) {
      builder[method] = vi.fn(() => builder);
    }
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve);
    const client = { from: vi.fn(() => builder) };
    const factory = { create: vi.fn(() => client) };
    const service = new CatalogService(factory as unknown as SupabaseUserClientFactory);

    await service.listProducts('d9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a', 'caller-access-token', {
      vertical: 'retail',
      search: '50%_off',
      limit: 10,
    });

    expect(builder.ilike).toHaveBeenCalledWith('name', '%50\\%\\_off%');
  });

  it('uses the caller token and scopes product listing to tenant and vertical', async () => {
    const builder: any = {};
    for (const method of ['select', 'eq', 'order', 'limit', 'ilike', 'or']) {
      builder[method] = vi.fn(() => builder);
    }
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve);
    const client = { from: vi.fn(() => builder) };
    const factory = { create: vi.fn(() => client) };
    const service = new CatalogService(factory as unknown as SupabaseUserClientFactory);

    await service.listProducts('d9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a', 'caller-access-token', {
      vertical: 'retail',
      limit: 10,
    });

    expect(factory.create).toHaveBeenCalledWith('caller-access-token');
    expect(client.from).toHaveBeenCalledWith('catalog_products');
    expect(builder.eq).toHaveBeenCalledWith('tenant_id', 'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a');
    expect(builder.eq).toHaveBeenCalledWith('vertical', 'retail');
    expect(builder.limit).toHaveBeenCalledWith(11);
  });
});

describe('CatalogService product commands', () => {
  it('creates a product and category links through one caller-scoped RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { id: '8c16de47-ef66-4a24-b6c4-94b53e8f3e1b', name: 'Coffee' },
      error: null,
    });
    const client = { rpc };
    const factory = { create: vi.fn(() => client) };
    const service = new CatalogService(factory as unknown as SupabaseUserClientFactory);

    const result = await service.createProduct(
      'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
      'caller-access-token',
      {
        vertical: 'restaurant',
        name: 'Coffee',
        categoryIds: ['4a3b2e1d-6c7f-4a8b-9c0d-1e2f3a4b5c6d'],
      },
    );

    expect(factory.create).toHaveBeenCalledWith('caller-access-token');
    expect(rpc).toHaveBeenCalledWith(
      'create_catalog_product_with_categories',
      expect.objectContaining({
        p_tenant_id: 'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
        p_vertical: 'restaurant',
        p_name: 'Coffee',
        p_category_ids: ['4a3b2e1d-6c7f-4a8b-9c0d-1e2f3a4b5c6d'],
      }),
    );
    expect(result).toEqual({
      id: '8c16de47-ef66-4a24-b6c4-94b53e8f3e1b',
      name: 'Coffee',
    });
  });
});

describe('CatalogService product category updates', () => {
  it('updates a product and replaces multiple category links through one caller-scoped RPC', async () => {
    const builder: any = {};
    for (const method of ['select', 'eq']) builder[method] = vi.fn(() => builder);
    builder.maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: '8c16de47-ef66-4a24-b6c4-94b53e8f3e1b',
        vertical: 'restaurant',
        name: 'Coffee',
        description: null,
        sku: 'COFFEE',
        barcode: null,
        unit_code: 'pcs',
        track_inventory: true,
        is_active: true,
      },
      error: null,
    });
    const updated = {
      id: '8c16de47-ef66-4a24-b6c4-94b53e8f3e1b',
      name: 'Coffee XL',
    };
    const rpc = vi.fn().mockResolvedValue({ data: updated, error: null });
    const client = { from: vi.fn(() => builder), rpc };
    const factory = { create: vi.fn(() => client) };
    const service = new CatalogService(factory as unknown as SupabaseUserClientFactory);
    const categoryIds = [
      '4a3b2e1d-6c7f-4a8b-9c0d-1e2f3a4b5c6d',
      '5b4c3d2e-7f8a-4b9c-8d0e-2f3a4b5c6d7e',
    ];

    const result = await service.updateProduct(
      'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
      '8c16de47-ef66-4a24-b6c4-94b53e8f3e1b',
      'caller-access-token',
      { name: 'Coffee XL', categoryIds },
    );

    expect(factory.create).toHaveBeenCalledWith('caller-access-token');
    expect(client.from).toHaveBeenCalledWith('catalog_products');
    expect(rpc).toHaveBeenCalledWith(
      'update_catalog_product_with_categories',
      expect.objectContaining({
        p_tenant_id: 'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
        p_product_id: '8c16de47-ef66-4a24-b6c4-94b53e8f3e1b',
        p_vertical: 'restaurant',
        p_name: 'Coffee XL',
        p_category_ids: categoryIds,
      }),
    );
    expect(result).toEqual(updated);
  });
});
