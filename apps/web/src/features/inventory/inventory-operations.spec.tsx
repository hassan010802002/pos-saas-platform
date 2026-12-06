// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryOperations } from './inventory-operations';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderOperations() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <InventoryOperations
        tenantId="tenant-1"
        basePath="/tenants/tenant-1/inventory"
        authUserId="user-1"
        accessToken="test-access-token"
        branchId="branch-1"
        vertical="restaurant"
        branches={[
          { id: 'branch-1', code: 'MAIN', name: 'الفرع الرئيسي', is_active: true },
          { id: 'branch-2', code: 'SECOND', name: 'الفرع الثاني', is_active: true },
        ]}
        canManage
        canApprove={false}
        onInventoryChanged={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

describe('InventoryOperations stock options', () => {
  it('loads unfiltered stock options independently and paginates beyond the first 100 items', async () => {
    let stockPage = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/inventory/stock?')) {
        expect(url).not.toContain('search=');
        expect(url).not.toContain('lowStockOnly=');
        stockPage += 1;

        if (stockPage === 1) {
          return {
            ok: true,
            json: async () => ({
              branchId: 'branch-1',
              vertical: 'restaurant',
              items: [
                {
                  productId: 'product-1',
                  variantId: null,
                  name: 'منتج 1',
                  unitCode: 'pcs',
                  quantityOnHand: 5,
                },
              ],
              nextCursor: 'cursor-page-2',
              hasMore: true,
              pageSize: 100,
            }),
          } as Response;
        }

        expect(url).toContain('cursor=cursor-page-2');
        return {
          ok: true,
          json: async () => ({
            branchId: 'branch-1',
            vertical: 'restaurant',
            items: [
              {
                productId: 'product-101',
                variantId: null,
                name: 'منتج 101',
                unitCode: 'pcs',
                quantityOnHand: 7,
              },
            ],
            nextCursor: null,
            hasMore: false,
            pageSize: 100,
          }),
        } as Response;
      }

      if (url.includes('/inventory/transfers?')) {
        return {
          ok: true,
          json: async () => ({ items: [], page: 1, pageSize: 20, total: 0, hasMore: false }),
        } as Response;
      }
      if (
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

    renderOperations();

    expect(await screen.findByRole('option', { name: /منتج 1/ })).toBeInTheDocument();
    const loadMore = screen.getByRole('button', { name: 'تحميل المزيد من الأصناف' });
    fireEvent.click(loadMore);

    expect(await screen.findByRole('option', { name: /منتج 101/ })).toBeInTheDocument();
    expect(stockPage).toBe(2);

    const transfersTab = screen.getByRole('tab', { name: /التحويلات/ });
    const auditTab = screen.getByRole('tab', { name: /سجل العمليات/ });
    transfersTab.focus();
    fireEvent.keyDown(transfersTab, { key: 'End' });
    expect(auditTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'inventory-operation-tab-audit',
    );
  });

  it('shows a retry action instead of a false empty state when transfers fail', async () => {
    let attempts = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/inventory/stock?')) {
        return {
          ok: true,
          json: async () => ({
            branchId: 'branch-1',
            vertical: 'restaurant',
            items: [],
            nextCursor: null,
            hasMore: false,
            pageSize: 100,
          }),
        } as Response;
      }
      if (url.includes('/inventory/transfers?')) {
        attempts += 1;
        if (attempts === 1) {
          return {
            ok: false,
            status: 500,
            json: async () => ({ message: 'Transfer service unavailable' }),
          } as Response;
        }
        return {
          ok: true,
          json: async () => ({ items: [], page: 1, pageSize: 20, total: 0, hasMore: false }),
        } as Response;
      }
      if (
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

    renderOperations();
    fireEvent.click(screen.getByRole('tab', { name: /التحويلات/ }));

    expect(await screen.findByText('Transfer service unavailable')).toBeInTheDocument();
    expect(screen.queryByText('لا توجد تحويلات مسجلة لهذا الفرع.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(await screen.findByText('لا توجد تحويلات مسجلة لهذا الفرع.')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});
