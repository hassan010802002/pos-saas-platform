// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryPage } from './inventory-page';

const mocks = vi.hoisted(() => ({
  role: 'inventory',
  session: null as null | { access_token: string },
  branches: [{ id: 'branch-1', code: 'MAIN', name: 'الفرع الرئيسي', is_active: true }],
}));

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ session: mocks.session }),
}));

vi.mock('../tenants/tenant-workspace-context', () => ({
  useTenantWorkspace: () => ({
    current: {
      tenant: {
        id: 'tenant-1',
        name: 'شركة تجريبية',
        slug: 'example',
        status: 'trialing',
        enabled_verticals: ['restaurant', 'retail'],
      },
      role: mocks.role,
      branch_memberships: mocks.branches.map((branch) => ({ branch })),
    },
  }),
}));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <InventoryPage />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  mocks.role = 'inventory';
  mocks.session = null;
  mocks.branches = [{ id: 'branch-1', code: 'MAIN', name: 'الفرع الرئيسي', is_active: true }];
});

describe('InventoryPage', () => {
  it('shows a focused stock overview and opens the movement form on demand', async () => {
    mocks.session = { access_token: 'test-access-token' };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/tenants/tenant-1/inventory/branches')) {
        return { ok: true, json: async () => mocks.branches } as Response;
      }
      if (url.includes('/inventory/stock?')) {
        return {
          ok: true,
          json: async () => ({
            branchId: 'branch-1',
            vertical: 'restaurant',
            items: [],
            nextCursor: null,
            hasMore: false,
            pageSize: 50,
          }),
        } as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    expect(screen.getByRole('heading', { name: 'إدارة المخازن' })).toBeInTheDocument();
    expect(screen.getByLabelText('الفرع')).toHaveValue('branch-1');
    expect(screen.getByRole('heading', { name: 'أرصدة المنتجات' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'تسجيل حركة جديدة' })).not.toBeInTheDocument();

    await screen.getByRole('tab', { name: /تسجيل حركة/ }).click();
    expect(screen.getByRole('heading', { name: 'تسجيل حركة جديدة' })).toBeInTheDocument();
    expect(screen.getByLabelText('نوع الحركة')).toBeInTheDocument();
  });

  it('does not show a permanent loading state when there is no signed-in session', () => {
    mocks.session = null;
    renderPage();
    expect(screen.getByRole('heading', { name: 'أرصدة المنتجات' })).toBeInTheDocument();
    expect(screen.queryByText('جارٍ تحميل الأرصدة...')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /تسجيل حركة/ })).not.toBeInTheDocument();
  });

  it('keeps viewing available but hides movement controls for read-only roles', () => {
    mocks.role = 'viewer';
    renderPage();
    expect(screen.getByRole('heading', { name: 'أرصدة المنتجات' })).toBeInTheDocument();
    expect(screen.getByText(/تسجيل الحركات وتعديل حدود التنبيه/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'تسجيل حركة جديدة' })).not.toBeInTheDocument();
  });

  it('loads every branch visible to the signed-in membership from the RLS-filtered branch endpoint', async () => {
    mocks.role = 'owner';
    mocks.session = { access_token: 'test-access-token' };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/tenants/tenant-1/inventory/branches')) {
        return {
          ok: true,
          json: async () => [
            {
              id: 'branch-1',
              code: 'MAIN',
              name: 'الفرع الرئيسي',
              is_active: true,
            },
            {
              id: 'branch-2',
              code: 'SECOND',
              name: 'فرع آخر',
              is_active: true,
            },
          ],
        } as Response;
      }
      if (url.includes('/inventory/stock?')) {
        return {
          ok: true,
          json: async () => ({
            branchId: 'branch-1',
            vertical: 'restaurant',
            items: [],
          }),
        } as Response;
      }
      if (url.includes('/inventory/movements?')) {
        return { ok: true, json: async () => [] } as Response;
      }
      if (
        url.includes('/inventory/transfers?') ||
        url.includes('/inventory/count-sessions?') ||
        url.includes('/inventory/adjustment-requests?') ||
        url.includes('/inventory/audit?')
      ) {
        return {
          ok: true,
          json: async () => ({ items: [], page: 1, pageSize: 20, total: 0, hasMore: false }),
        } as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    expect(await screen.findByRole('option', { name: 'فرع آخر · SECOND' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/tenants/tenant-1/inventory/branches'),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-access-token',
        }),
      }),
    );
  });

  it('opens a dedicated adjustment workspace with a pending queue and request form', async () => {
    mocks.role = 'owner';
    mocks.session = { access_token: 'test-access-token' };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/tenants/tenant-1/inventory/branches')) {
        return { ok: true, json: async () => mocks.branches } as Response;
      }
      if (url.includes('/inventory/stock?')) {
        return {
          ok: true,
          json: async () => ({
            branchId: 'branch-1',
            vertical: 'restaurant',
            items: [
              {
                productId: 'product-1',
                variantId: null,
                name: 'منتج تجريبي',
                sku: 'SKU-1',
                barcode: null,
                unitCode: 'pcs',
                balanceId: 'balance-1',
                quantityOnHand: 12,
                reorderLevel: 2,
                lastMovementAt: null,
                lowStock: false,
              },
            ],
          }),
        } as Response;
      }
      if (url.includes('/inventory/movements?')) {
        return { ok: true, json: async () => [] } as Response;
      }
      if (
        url.includes('/inventory/transfers?') ||
        url.includes('/inventory/count-sessions?') ||
        url.includes('/inventory/adjustment-requests?') ||
        url.includes('/inventory/audit?')
      ) {
        return {
          ok: true,
          json: async () => ({ items: [], page: 1, pageSize: 20, total: 0, hasMore: false }),
        } as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();
    await screen.getByRole('tab', { name: /التسوية/ }).click();

    expect(
      await screen.findByRole('heading', { name: 'إدارة تسويات المخزون' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'طلبات التسوية المعلقة' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'إنشاء طلب تسوية' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إرسال طلب التسوية' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'التحويلات' })).not.toBeInTheDocument();
  });

  it('explains when the user has no active branch assignment', () => {
    mocks.branches = [];
    renderPage();
    expect(screen.getByText(/لا يوجد فرع نشط متاح لحسابك/)).toBeInTheDocument();
    expect(screen.getByText(/اطلب من مسؤول الشركة إضافتك إلى فرع/)).toBeInTheDocument();
    expect(screen.getByLabelText('الفرع')).toBeDisabled();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);
  });

  it('shows a clear label for a received branch transfer in the movement history', async () => {
    mocks.session = { access_token: 'test-access-token' };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/tenants/tenant-1/inventory/branches')) {
        return { ok: true, json: async () => mocks.branches } as Response;
      }
      if (url.includes('/inventory/stock?')) {
        return {
          ok: true,
          json: async () => ({
            branchId: 'branch-1',
            vertical: 'restaurant',
            items: [],
            nextCursor: null,
            hasMore: false,
            pageSize: 50,
          }),
        } as Response;
      }
      if (url.includes('/inventory/movements?')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: 'movement-transfer-in',
                product_id: 'product-1',
                variant_id: null,
                movement_type: 'transfer_in',
                quantity_delta: 3,
                notes: null,
                created_at: '2026-12-05T10:00:00Z',
                product: { name: 'أرز', sku: 'RICE-1' },
                variant: null,
              },
            ],
            nextCursor: null,
            hasMore: false,
            pageSize: 30,
          }),
        } as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /حركات المخزن/ }));

    expect(await screen.findByText(/استلام تحويل من فرع آخر/)).toBeInTheDocument();
  });

  it('offers a retry after the initial stock request fails', async () => {
    mocks.session = { access_token: 'test-access-token' };
    let stockAttempts = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/tenants/tenant-1/inventory/branches')) {
        return { ok: true, json: async () => mocks.branches } as Response;
      }
      if (url.includes('/inventory/stock?')) {
        stockAttempts += 1;
        if (stockAttempts === 1) {
          return {
            ok: false,
            json: async () => ({ message: 'تعذر تحميل الأرصدة' }),
          } as Response;
        }
        return {
          ok: true,
          json: async () => ({
            branchId: 'branch-1',
            vertical: 'restaurant',
            items: [
              {
                productId: 'product-1',
                variantId: null,
                name: 'مياه معدنية',
                sku: 'WATER-1',
                barcode: null,
                unitCode: 'pcs',
                balanceId: 'balance-1',
                quantityOnHand: 8,
                reorderLevel: 2,
                lastMovementAt: null,
                lowStock: false,
              },
            ],
            nextCursor: null,
            hasMore: false,
            pageSize: 50,
          }),
        } as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    const retryButton = await screen.findByRole('button', { name: 'إعادة المحاولة' });
    fireEvent.click(retryButton);

    expect(await screen.findByText('مياه معدنية')).toBeInTheDocument();
    expect(stockAttempts).toBe(2);
  });

  it('links the selected warehouse tab to its panel and supports keyboard navigation', () => {
    renderPage();
    const stockTab = screen.getByRole('tab', { name: /أرصدة المنتجات/ });
    const stockPanel = screen.getByRole('tabpanel');
    expect(stockTab).toHaveAttribute('aria-controls', 'inventory-panel-stock');
    expect(stockPanel).toHaveAttribute('aria-labelledby', 'inventory-tab-stock');

    const lastTab = screen.getByRole('tab', { name: /حركات المخزن/ });
    stockTab.focus();
    fireEvent.keyDown(stockTab, { key: 'End' });
    expect(lastTab).toHaveAttribute('aria-selected', 'true');
  });
});
