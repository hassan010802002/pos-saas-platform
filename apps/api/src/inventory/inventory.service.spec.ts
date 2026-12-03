import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InventoryService, toInventoryQuantityChange } from './inventory.service';
import type { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';

describe('inventory movement quantity mapping', () => {
  it('posts opening balances, receipts and returns as positive movements', () => {
    for (const movementType of ['opening_balance', 'receipt', 'return'] as const) {
      expect(toInventoryQuantityChange({ movementType, quantity: 4.125 })).toEqual({
        movementType,
        quantityDelta: 4.125,
      });
    }
  });

  it('maps adjustment direction into signed ledger entries', () => {
    expect(
      toInventoryQuantityChange({
        movementType: 'adjustment',
        direction: 'in',
        quantity: 3,
      }),
    ).toEqual({
      movementType: 'adjustment_in',
      quantityDelta: 3,
    });
    expect(
      toInventoryQuantityChange({
        movementType: 'adjustment',
        direction: 'out',
        quantity: 3,
      }),
    ).toEqual({
      movementType: 'adjustment_out',
      quantityDelta: -3,
    });
  });

  it('always subtracts waste from on-hand stock', () => {
    expect(toInventoryQuantityChange({ movementType: 'waste', quantity: 1.5 })).toEqual({
      movementType: 'waste',
      quantityDelta: -1.5,
    });
  });

  it('accepts decimal quantities despite normal IEEE-754 representation noise', () => {
    expect(toInventoryQuantityChange({ movementType: 'receipt', quantity: 1.001 })).toEqual({
      movementType: 'receipt',
      quantityDelta: 1.001,
    });
    expect(
      toInventoryQuantityChange({
        movementType: 'receipt',
        quantity: 123456789.125,
      }),
    ).toEqual({
      movementType: 'receipt',
      quantityDelta: 123456789.125,
    });
  });

  it('rejects zero, negative, more than three decimal places, and non-finite quantities', () => {
    for (const quantity of [
      0,
      -1,
      1.0001,
      1.00001,
      1_000_000_001,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(() => toInventoryQuantityChange({ movementType: 'receipt', quantity })).toThrow(
        BadRequestException,
      );
    }
  });

  it('requires a direction for adjustments and rejects it on unrelated movement types', () => {
    expect(() => toInventoryQuantityChange({ movementType: 'adjustment', quantity: 1 })).toThrow(
      BadRequestException,
    );
    expect(() =>
      toInventoryQuantityChange({
        movementType: 'receipt',
        direction: 'out',
        quantity: 1,
      }),
    ).toThrow(BadRequestException);
  });
});

describe('InventoryService branch discovery', () => {
  it('returns only active branches visible through the caller-scoped RLS client', async () => {
    const rows = [{ id: 'branch-1', code: 'MAIN', name: 'Main Branch', is_active: true }];
    const builder: any = {};
    for (const method of ['select', 'eq', 'order', 'limit']) {
      builder[method] = vi.fn(() => builder);
    }
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(resolve);

    const client = { from: vi.fn(() => builder) };
    const clients = {
      create: vi.fn().mockReturnValue(client),
    } as unknown as SupabaseUserClientFactory;
    const service = new InventoryService(clients);

    await expect(service.listBranches('tenant-1', 'caller-token')).resolves.toEqual(rows);
    expect(clients.create).toHaveBeenCalledWith('caller-token');
    expect(client.from).toHaveBeenCalledWith('branches');
    expect(builder.eq).toHaveBeenCalledWith('tenant_id', 'tenant-1');
    expect(builder.eq).toHaveBeenCalledWith('is_active', true);
    expect(builder.limit).toHaveBeenCalledWith(200);
  });
});

describe('InventoryService movement idempotency', () => {
  const movement = {
    branchId: 'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
    vertical: 'restaurant' as const,
    productId: '6f4a8d96-7b1d-4b8f-9f25-49f51a4b6b11',
    movementType: 'receipt' as const,
    quantity: 2,
    idempotencyKey: '4b1a2c3d-4e5f-4a6b-8c9d-0e1f2a3b4c5d',
  };

  it('posts a new movement through the caller token and marks it as not replayed', async () => {
    const created = {
      id: 'movement-new',
      branch_id: movement.branchId,
      vertical: movement.vertical,
      product_id: movement.productId,
      variant_id: null,
      movement_type: 'receipt',
      quantity_delta: 2,
      notes: null,
      created_by: 'user-1',
      created_at: '2026-12-02T18:00:00Z',
    };
    const builder: any = {};
    builder.insert = vi.fn(() => builder);
    builder.select = vi.fn(() => builder);
    builder.single = vi.fn().mockResolvedValue({ data: created, error: null });
    const client = { from: vi.fn(() => builder) };
    const clients = {
      create: vi.fn().mockReturnValue(client),
    } as unknown as SupabaseUserClientFactory;
    const service = new InventoryService(clients);

    await expect(service.createMovement('tenant-1', 'caller-token', movement)).resolves.toEqual({
      ...created,
      replayed: false,
    });
    expect(clients.create).toHaveBeenCalledWith('caller-token');
    expect(builder.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant_id: 'tenant-1',
        branch_id: movement.branchId,
        product_id: movement.productId,
        quantity_delta: 2,
        idempotency_key: movement.idempotencyKey,
      }),
    );
  });

  it('returns the original row for a retry with the same idempotency key and payload', async () => {
    const existing = {
      id: 'movement-1',
      branch_id: movement.branchId,
      vertical: movement.vertical,
      product_id: movement.productId,
      variant_id: null,
      movement_type: 'receipt',
      quantity_delta: 2,
      notes: null,
      created_by: 'user-1',
      created_at: '2026-12-02T18:00:00Z',
      idempotency_key: movement.idempotencyKey,
    };
    const insertBuilder: any = {};
    insertBuilder.insert = vi.fn(() => insertBuilder);
    insertBuilder.select = vi.fn(() => insertBuilder);
    insertBuilder.single = vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } });

    const lookupBuilder: any = {};
    lookupBuilder.select = vi.fn(() => lookupBuilder);
    lookupBuilder.eq = vi.fn(() => lookupBuilder);
    lookupBuilder.maybeSingle = vi.fn().mockResolvedValue({ data: existing, error: null });

    const client = {
      from: vi.fn().mockReturnValueOnce(insertBuilder).mockReturnValueOnce(lookupBuilder),
    };
    const clients = {
      create: vi.fn().mockReturnValue(client),
    } as unknown as SupabaseUserClientFactory;
    const service = new InventoryService(clients);

    await expect(service.createMovement('tenant-1', 'caller-token', movement)).resolves.toEqual({
      ...existing,
      replayed: true,
    });
    expect(insertBuilder.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant_id: 'tenant-1',
        quantity_delta: 2,
        idempotency_key: movement.idempotencyKey,
      }),
    );
  });

  it('rejects reuse of an idempotency key with a different payload', async () => {
    const existing = {
      id: 'movement-1',
      branch_id: movement.branchId,
      vertical: movement.vertical,
      product_id: movement.productId,
      variant_id: null,
      movement_type: 'receipt',
      quantity_delta: 4,
      notes: null,
      created_by: 'user-1',
      created_at: '2026-12-02T18:00:00Z',
      idempotency_key: movement.idempotencyKey,
    };
    const insertBuilder: any = {};
    insertBuilder.insert = vi.fn(() => insertBuilder);
    insertBuilder.select = vi.fn(() => insertBuilder);
    insertBuilder.single = vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } });
    const lookupBuilder: any = {};
    lookupBuilder.select = vi.fn(() => lookupBuilder);
    lookupBuilder.eq = vi.fn(() => lookupBuilder);
    lookupBuilder.maybeSingle = vi.fn().mockResolvedValue({ data: existing, error: null });
    const client = {
      from: vi.fn().mockReturnValueOnce(insertBuilder).mockReturnValueOnce(lookupBuilder),
    };
    const clients = {
      create: vi.fn().mockReturnValue(client),
    } as unknown as SupabaseUserClientFactory;
    const service = new InventoryService(clients);

    await expect(
      service.createMovement('tenant-1', 'caller-token', movement),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('InventoryService Phase 4B atomic transfer', () => {
  it('forwards a tenant-scoped transfer to the atomic database RPC with caller auth', async () => {
    const result = { id: 'transfer-1', replayed: false };
    const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
    const clients = {
      create: vi.fn().mockReturnValue({ rpc }),
    } as unknown as SupabaseUserClientFactory;
    const service = new InventoryService(clients);
    const dto = {
      fromBranchId: 'd9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
      toBranchId: 'e9f6a8f2-4e0a-4cdd-8c09-9d8c1cfc0f7a',
      vertical: 'restaurant' as const,
      productId: '6f4a8d96-7b1d-4b8f-9f25-49f51a4b6b11',
      quantity: 2.5,
      idempotencyKey: '4b1a2c3d-4e5f-4a6b-8c9d-0e1f2a3b4c5d',
      notes: 'Branch replenishment',
    };
    await expect(service.createTransfer('tenant-1', 'caller-token', dto)).resolves.toEqual(result);
    expect(clients.create).toHaveBeenCalledWith('caller-token');
    expect(rpc).toHaveBeenCalledWith(
      'create_inventory_stock_transfer',
      expect.objectContaining({
        p_tenant_id: 'tenant-1',
        p_from_branch_id: dto.fromBranchId,
        p_to_branch_id: dto.toBranchId,
        p_product_id: dto.productId,
        p_quantity: 2.5,
        p_idempotency_key: dto.idempotencyKey,
      }),
    );
  });
});
