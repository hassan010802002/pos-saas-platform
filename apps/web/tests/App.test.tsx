// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  user: { email: 'operator@example.test' },
  error: null as string | null,
  tenantId: 'tenant-1',
}));

vi.mock('../src/features/auth/auth-context', () => ({
  useAuth: () => ({
    user: authMocks.user,
    signOut: authMocks.signOut,
    error: authMocks.error,
    session: null,
  }),
}));

vi.mock('../src/features/inventory/inventory-page', () => ({
  InventoryPage: () => (
    <section>
      <h1>إدارة المخازن</h1>
    </section>
  ),
}));

vi.mock('../src/features/catalog/catalog-page', () => ({
  CatalogPage: () => (
    <section>
      <h1>المنتجات والكتالوج</h1>
    </section>
  ),
}));

vi.mock('../src/features/tenants/tenant-workspace-context', () => ({
  useTenantWorkspace: () => ({
    memberships: [{ tenant: { id: 'tenant-1', name: 'Example Group' } }],
    current: {
      tenant: {
        id: authMocks.tenantId,
        name: 'Example Group',
        slug: 'example-group',
        status: 'trialing',
        enabled_verticals: ['restaurant'],
      },
      role: 'owner',
      branch_memberships: [
        {
          branch: {
            id: 'branch-1',
            code: 'MAIN',
            name: 'Main Branch',
            timezone: 'Africa/Cairo',
            is_active: true,
          },
        },
      ],
    },
    selectTenant: vi.fn(),
  }),
}));

import App from '../src/app/App';

function renderApp(initialPath = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  authMocks.signOut.mockReset().mockResolvedValue(undefined);
  authMocks.error = null;
  authMocks.tenantId = 'tenant-1';
});

afterEach(() => cleanup());

describe('Dashboard App', () => {
  it('renders the brand and dashboard heading', () => {
    renderApp();
    expect(screen.getByText('POS Platform')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'لوحة التحكم' })).toBeInTheDocument();
  });

  it('renders every primary navigation entry as a link to a real route', () => {
    renderApp();
    const navigation = screen.getByRole('navigation', {
      name: 'القائمة الرئيسية',
    });
    const expectedItems = [
      'لوحة التحكم',
      'نقطة البيع',
      'الطلبات والمبيعات',
      'المنتجات والكتالوج',
      'المخازن',
      'الشركات والفروع',
      'المستخدمون والصلاحيات',
      'المدفوعات',
      'الطابعات',
      'الإعدادات',
    ];
    const links = within(navigation).getAllByRole('link');
    expect(links).toHaveLength(expectedItems.length);
    for (const item of expectedItems) {
      expect(within(navigation).getByRole('link', { name: item })).toBeInTheDocument();
    }
    expect(within(navigation).getByRole('link', { name: 'لوحة التحكم' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(navigation).getByRole('link', { name: 'المخازن' })).toHaveAttribute(
      'href',
      '/inventory',
    );
  });

  it('opens the inventory workspace from the primary navigation', async () => {
    renderApp();
    const navigation = screen.getByRole('navigation', {
      name: 'القائمة الرئيسية',
    });
    fireEvent.click(within(navigation).getByRole('link', { name: 'المخازن' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'إدارة المخازن' }),
    ).toBeInTheDocument();
  });

  it('restores the current workspace from the URL on a fresh load', async () => {
    renderApp('/inventory');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'إدارة المخازن' }),
    ).toBeInTheDocument();
  });

  it('renders a planned-module route instead of a disabled control', async () => {
    renderApp('/pos');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'نقطة البيع' }),
    ).toBeInTheDocument();
    expect(screen.getByText('قيد التطوير')).toBeInTheDocument();
  });

  it('shows real workspace values rather than placeholder metrics', () => {
    renderApp();
    for (const card of ['حالة الاتصال', 'الفرع الحالي', 'نوع النشاط', 'صلاحيتك']) {
      expect(screen.getByText(card)).toBeInTheDocument();
    }
    // The branch appears in the sidebar and again on the workspace card.
    expect(screen.getAllByText('Main Branch').length).toBeGreaterThan(0);
    expect(screen.getAllByText('owner').length).toBeGreaterThan(0);
    // The old dashboard rendered a dash for every unavailable number.
    expect(screen.queryByText('إجمالي المبيعات اليوم')).not.toBeInTheDocument();
    expect(screen.queryByText('الطلبات النشطة')).not.toBeInTheDocument();
  });

  it('renders the platform modules and their current phase statuses', () => {
    const { container } = renderApp();
    const moduleList = container.querySelector('.module-list');
    expect(moduleList).not.toBeNull();
    const moduleListQueries = within(moduleList as HTMLElement);
    for (const moduleName of [
      'الشركات والفروع والصلاحيات',
      'المنتجات والكتالوج',
      'المخازن',
      'المبيعات ونقطة البيع',
      'المدفوعات والمزامنة',
    ]) {
      expect(moduleListQueries.getByText(moduleName)).toBeInTheDocument();
    }
    expect(moduleListQueries.getByText('الأساس جاهز')).toBeInTheDocument();
    expect(moduleListQueries.getAllByText('جاهز')).toHaveLength(2);
    expect(moduleListQueries.getAllByText('قيد التطوير')).toHaveLength(2);
  });

  it('does not pretend a demo company or demo user is connected', () => {
    renderApp();
    // The tenant name appears in the sidebar and again on the workspace card.
    expect(screen.getAllByText('Example Group').length).toBeGreaterThan(0);
    expect(screen.queryByText('مدير النظام')).not.toBeInTheDocument();
    expect(screen.getByText('operator@example.test')).toBeInTheDocument();
  });
});

describe('Authenticated dashboard controls', () => {
  it('shows the authenticated email instead of a fake demo user', () => {
    renderApp();
    expect(screen.getByText('operator@example.test')).toBeInTheDocument();
    expect(screen.queryByText('مدير النظام')).not.toBeInTheDocument();
  });

  it('signs the current user out from the dashboard', async () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الخروج' }));
    await waitFor(() => expect(authMocks.signOut).toHaveBeenCalledTimes(1));
  });
});
