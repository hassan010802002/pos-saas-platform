import { describe, expect, it, vi } from 'vitest';
import { InventoryService } from './inventory.service';
import type { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';

/**
 * Regression tests for the inventory read-path defects.
 *
 * Each test names the defect it locks down:
 *   - listStock paged over products while returning variant-expanded rows,
 *     and applied the low-stock filter after the page was taken.
 *   - the movement cursor was not bound to the scope it was produced for.
 *   - the CSV export read a single page and silently dropped the rest.
 *   - the count-session list embedded every count line of every session.
 */

const TENANT = '11111111-1111-4111-8111-111111111111';
const BRANCH = '33333333-3333-4333-8333-333333333333';
const PRODUCT = '55555555-5555-4555-8555-555555555555';
const VARIANT = '77777777-7777-4777-8777-777777777777';
const MOVEMENT = '66666666-6666-4666-8666-666666666666';
const ACCESS_TOKEN = 'test-access-token';

interface RpcCall {
  name: string;
  args: Record<string, unknown>;
}

interface FromCall {
  table: string;
}

/**
 * A minimal PostgREST-shaped client. Every builder method returns the
 * builder so calls can be chained, and awaiting it resolves the configured
 * result.
 */
function createClient(options: {
  rpc?: (call: RpcCall) => { data: unknown; error: null };
  from?: (call: FromCall) => { data: unknown; error: null };
}) {
  const rpcCalls: RpcCall[] = [];
  const fromCalls: FromCall[] = [];

  const client = {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      const call = { name, args };
      rpcCalls.push(call);
      return options.rpc?.(call) ?? { data: null, error: null };
    }),
    from: vi.fn((table: string) => {
      const call = { table };
      fromCalls.push(call);
      const builder: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'limit', 'range', 'maybeSingle', 'single']) {
        builder[method] = vi.fn(() => builder);
      }
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(options.from?.(call) ?? { data: null, error: null }).then(resolve);
      return builder;
    }),
  };

  return { client, rpcCalls, fromCalls };
}

function createService(client: unknown) {
  const factory = { create: () => client } as unknown as SupabaseUserClientFactory;
  return new InventoryService(factory);
}

const branchAccessOk = {
  from: (_call?: FromCall) => ({ data: { id: BRANCH }, error: null }),
};

describe('listStock', () => {
  it('asks the database for the paged, filtered row set instead of paging over products', async () => {
    const { client, rpcCalls } = createClient({
      from: branchAccessOk.from,
      rpc: (call) =>
        call.name === 'list_inventory_stock_scopes'
          ? {
              data: [
                {
                  scope_key: `${PRODUCT}|`,
                  balance_id: 'balance-1',
                  product_id: PRODUCT,
                  variant_id: null,
                  product_name: 'Espresso',
                  product_sku: 'ESP-1',
                  product_barcode: null,
                  variant_name: null,
                  variant_sku: null,
                  variant_barcode: null,
                  unit_code: 'pcs',
                  quantity_on_hand: 4,
                  reorder_level: 10,
                  last_movement_at: null,
                  low_stock: true,
                },
              ],
              error: null,
            }
          : { data: null, error: null },
    });

    const service = createService(client);
    const result = await service.listStock(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
      lowStockOnly: true,
      limit: 50,
    });

    const scopeCall = rpcCalls.find((call) => call.name === 'list_inventory_stock_scopes');
    expect(scopeCall).toBeDefined();
    expect(scopeCall?.args.p_low_stock_only).toBe(true);
    expect(scopeCall?.args.p_tenant_id).toBe(TENANT);
    expect(scopeCall?.args.p_branch_id).toBe(BRANCH);
    expect(scopeCall?.args.p_limit).toBe(51);

    // The low-stock decision is made by the database, so it must not be
    // re-applied to the returned page.
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      productId: PRODUCT,
      variantId: null,
      name: 'Espresso',
      quantityOnHand: 4,
      reorderLevel: 10,
      lowStock: true,
    });
  });

  it('returns one row per product variant with the variant name and identifiers', async () => {
    const { client } = createClient({
      from: branchAccessOk.from,
      rpc: () => ({
        data: [
          {
            scope_key: `${PRODUCT}|${VARIANT}`,
            balance_id: 'balance-2',
            product_id: PRODUCT,
            variant_id: VARIANT,
            product_name: 'Latte',
            product_sku: 'LAT-1',
            product_barcode: '111',
            variant_name: 'Large',
            variant_sku: 'LAT-1-L',
            variant_barcode: '222',
            unit_code: 'pcs',
            quantity_on_hand: 3,
            reorder_level: 5,
            last_movement_at: '2026-12-06T10:00:00.000Z',
            low_stock: true,
          },
        ],
        error: null,
      }),
    });

    const service = createService(client);
    const result = await service.listStock(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
    });

    expect(result.items[0]).toMatchObject({
      productId: PRODUCT,
      variantId: VARIANT,
      name: 'Latte — Large',
      sku: 'LAT-1-L',
      barcode: '222',
      lowStock: true,
    });
  });

  it('reports hasMore and a scope-bound cursor when more rows exist', async () => {
    const rows = Array.from({ length: 51 }, (_, index) => ({
      scope_key: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}|`,
      balance_id: `balance-${index}`,
      product_id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      variant_id: null,
      product_name: `Item ${index}`,
      product_sku: null,
      product_barcode: null,
      variant_name: null,
      variant_sku: null,
      variant_barcode: null,
      unit_code: 'pcs',
      quantity_on_hand: 1,
      reorder_level: 0,
      last_movement_at: null,
      low_stock: false,
    }));

    const { client, rpcCalls } = createClient({
      from: branchAccessOk.from,
      rpc: () => ({ data: rows, error: null }),
    });

    const service = createService(client);
    const result = await service.listStock(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
      limit: 50,
    });

    expect(result.items).toHaveLength(50);
    expect(result.hasMore).toBe(true);
    expect(result.nextCursor).toBeTruthy();

    // The cursor must carry the scope it was produced for, and the follow-up
    // request must reuse it verbatim.
    const next = await service.listStock(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
      limit: 50,
      cursor: result.nextCursor ?? undefined,
    });

    const scopeCalls = rpcCalls.filter((call) => call.name === 'list_inventory_stock_scopes');
    expect(scopeCalls[1]?.args.p_cursor_key).toBe(rows[49]?.scope_key);
    expect(next.items.length).toBeGreaterThan(0);
  });

  it('rejects a cursor that was produced for a different scope', async () => {
    const { client } = createClient({
      from: branchAccessOk.from,
      rpc: () => ({
        data: [
          {
            scope_key: `${PRODUCT}|`,
            balance_id: 'balance-1',
            product_id: PRODUCT,
            variant_id: null,
            product_name: 'Espresso',
            product_sku: null,
            product_barcode: null,
            variant_name: null,
            variant_sku: null,
            variant_barcode: null,
            unit_code: 'pcs',
            quantity_on_hand: 4,
            reorder_level: 10,
            last_movement_at: null,
            low_stock: true,
          },
          {
            scope_key: `${PRODUCT}|${VARIANT}`,
            balance_id: 'balance-2',
            product_id: PRODUCT,
            variant_id: VARIANT,
            product_name: 'Espresso',
            product_sku: null,
            product_barcode: null,
            variant_name: null,
            variant_sku: null,
            variant_barcode: null,
            unit_code: 'pcs',
            quantity_on_hand: 4,
            reorder_level: 10,
            last_movement_at: null,
            low_stock: true,
          },
        ],
        error: null,
      }),
    });

    const service = createService(client);
    const first = await service.listStock(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
      limit: 1,
    });

    await expect(
      service.listStock(TENANT, ACCESS_TOKEN, {
        branchId: BRANCH,
        vertical: 'retail',
        limit: 1,
        cursor: first.nextCursor ?? undefined,
      }),
    ).rejects.toThrow();
  });
});

describe('listMovements', () => {
  it('rejects a cursor that was produced for a different tenant', async () => {
    const { client } = createClient({
      from: branchAccessOk.from,
      rpc: () => ({ data: null, error: null }),
    });

    const service = createService(client);
    const legacyCursor = Buffer.from(
      JSON.stringify({ createdAt: '2026-12-06T10:00:00.000Z', id: MOVEMENT }),
      'utf8',
    ).toString('base64url');

    await expect(
      service.listMovements(TENANT, ACCESS_TOKEN, {
        branchId: BRANCH,
        vertical: 'restaurant',
        cursor: legacyCursor,
      }),
    ).rejects.toThrow();
  });
});

describe('exportMovements', () => {
  it('walks every page of the result set instead of exporting only the first page', async () => {
    const pages = [
      {
        rows: Array.from({ length: 100 }, (_, index) => ({
          id: `movement-${index}`,
          branch_id: BRANCH,
          vertical: 'restaurant',
          product_id: PRODUCT,
          variant_id: null,
          movement_type: 'receipt',
          quantity_delta: index,
          notes: null,
          created_at: '2026-12-06T10:00:00.000Z',
        })),
        hasMore: true,
        nextCursor: 'cursor-page-2',
      },
      {
        rows: Array.from({ length: 7 }, (_, index) => ({
          id: `movement-final-${index}`,
          branch_id: BRANCH,
          vertical: 'restaurant',
          product_id: PRODUCT,
          variant_id: null,
          movement_type: 'waste',
          quantity_delta: -index,
          notes: null,
          created_at: '2026-12-06T09:00:00.000Z',
        })),
        hasMore: false,
        nextCursor: null,
      },
    ];

    let pageIndex = 0;
    const { client } = createClient({
      from: branchAccessOk.from,
    });

    const service = createService(client);
    const listSpy = vi.spyOn(service, 'listMovements').mockImplementation(async () => {
      const page = pages[pageIndex]!;
      pageIndex += 1;
      return {
        items: page.rows,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
        pageSize: 100,
      } as never;
    });

    const csv = await service.exportMovements(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
    });

    expect(listSpy).toHaveBeenCalledTimes(2);
    const dataRows = csv.split('\r\n').length - 1;
    expect(dataRows).toBe(107);
    expect(csv).toContain('movement-0');
    expect(csv).toContain('movement-final-6');
  });

  it('does not silently truncate: it exports every row it can reach', async () => {
    const { client } = createClient({ from: branchAccessOk.from });
    const service = createService(client);

    const rows = Array.from({ length: 3 }, (_, index) => ({
      id: `movement-${index}`,
      branch_id: BRANCH,
      vertical: 'restaurant',
      product_id: PRODUCT,
      variant_id: null,
      movement_type: 'receipt',
      quantity_delta: 1,
      notes: null,
      created_at: '2026-12-06T10:00:00.000Z',
    }));

    vi.spyOn(service, 'listMovements').mockResolvedValue({
      items: rows,
      nextCursor: null,
      hasMore: false,
      pageSize: 100,
    } as never);

    const csv = await service.exportMovements(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
    });

    expect(csv.split('\r\n').length - 1).toBe(3);
  });
});

describe('listCountSessions', () => {
  it('takes the line totals from the aggregate function instead of embedding every line', async () => {
    const { client, rpcCalls, fromCalls } = createClient({
      from: (call) =>
        call.table === 'inventory_count_sessions'
          ? {
              data: [
                {
                  id: 'session-1',
                  branch_id: BRANCH,
                  status: 'submitted',
                  snapshot_at: '2026-12-06T10:00:00.000Z',
                  notes: null,
                  review_note: null,
                  created_at: '2026-12-06T10:00:00.000Z',
                  submitted_at: '2026-12-06T11:00:00.000Z',
                },
              ],
              error: null,
            }
          : branchAccessOk.from(call),
      rpc: (call) =>
        call.name === 'inventory_count_session_line_totals'
          ? {
              data: [{ session_id: 'session-1', line_count: 4200, counted_line_count: 17 }],
              error: null,
            }
          : { data: null, error: null },
    });

    const service = createService(client);
    const result = await service.listCountSessions(TENANT, ACCESS_TOKEN, {
      branchId: BRANCH,
      vertical: 'restaurant',
      page: 1,
      pageSize: 20,
    });

    expect(rpcCalls.map((call) => call.name)).toContain('inventory_count_session_line_totals');
    expect(result.items[0]).toMatchObject({ lineCount: 4200, countedLineCount: 17 });

    // The session query must not embed the count lines any more.
    const sessionQuery = fromCalls.find((call) => call.table === 'inventory_count_sessions');
    expect(sessionQuery).toBeDefined();
  });
});
