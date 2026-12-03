// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
      <h1>إدارة المخزون</h1>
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

beforeEach(() => {
  authMocks.signOut.mockReset().mockResolvedValue(undefined);
  authMocks.error = null;
  authMocks.tenantId = 'tenant-1';
});

afterEach(() => cleanup());

describe('Dashboard App', () => {
  it('renders the brand and dashboard heading', () => {
    render(<App />);
    expect(screen.getByText('POS Platform')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'لوحة التحكم' })).toBeInTheDocument();
  });

  it('renders all primary navigation buttons with the correct availability', () => {
    render(<App />);
    const navigation = screen.getByRole('navigation', {
      name: 'القائمة الرئيسية',
    });
    const expectedItems = [
      'لوحة التحكم',
      'نقطة البيع',
      'الطلبات والمبيعات',
      'المنتجات والكتالوج',
      'المخزون',
      'الشركات والفروع',
      'المستخدمون والصلاحيات',
      'المدفوعات',
      'الطابعات',
      'الإعدادات',
    ];
    expect(within(navigation).getAllByRole('button')).toHaveLength(expectedItems.length);
    for (const item of expectedItems) {
      expect(within(navigation).getByRole('button', { name: item })).toBeInTheDocument();
    }
    expect(within(navigation).getByRole('button', { name: 'لوحة التحكم' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(navigation).getByRole('button', { name: 'المنتجات والكتالوج' })).toBeEnabled();
    expect(within(navigation).getByRole('button', { name: 'المخزون' })).toBeEnabled();
    expect(within(navigation).getByRole('button', { name: 'نقطة البيع' })).toBeDisabled();
    expect(within(navigation).getByRole('button', { name: 'الطلبات والمبيعات' })).toBeDisabled();
  });

  it('opens the inventory workspace from the primary navigation', () => {
    render(<App />);
    const navigation = screen.getByRole('navigation', {
      name: 'القائمة الرئيسية',
    });
    fireEvent.click(within(navigation).getByRole('button', { name: 'المخزون' }));
    expect(screen.getByRole('heading', { level: 1, name: 'إدارة المخزون' })).toBeInTheDocument();
  });

  it('renders the dashboard metrics available in the catalog phase', () => {
    render(<App />);
    for (const metric of [
      'إجمالي المبيعات اليوم',
      'الطلبات النشطة',
      'المنتجات النشطة',
      'حالة المزامنة',
    ]) {
      expect(screen.getByText(metric)).toBeInTheDocument();
    }
    expect(screen.getByText('غير متصل')).toBeInTheDocument();
    expect(screen.queryByText('الفروع النشطة')).not.toBeInTheDocument();
  });

  it('renders the platform modules and their current phase statuses', () => {
    const { container } = render(<App />);
    const moduleList = container.querySelector('.module-list');
    expect(moduleList).not.toBeNull();
    const moduleListQueries = within(moduleList as HTMLElement);
    for (const moduleName of [
      'الشركات والفروع والصلاحيات',
      'المنتجات والكتالوج',
      'المخزون',
      'المبيعات ونقطة البيع',
      'المدفوعات والمزامنة',
    ]) {
      expect(moduleListQueries.getByText(moduleName)).toBeInTheDocument();
    }
    expect(moduleListQueries.getByText('الأساس جاهز')).toBeInTheDocument();
    expect(moduleListQueries.getAllByText('قيد التنفيذ')).toHaveLength(2);
    expect(moduleListQueries.queryByText('المرحلة التالية')).not.toBeInTheDocument();
    expect(moduleListQueries.getAllByText('لاحقًا')).toHaveLength(2);
  });

  it('does not pretend a demo company or demo user is connected', () => {
    render(<App />);
    expect(screen.getByText('Example Group')).toBeInTheDocument();
    expect(screen.queryByText('مدير النظام')).not.toBeInTheDocument();
    expect(screen.getByText('operator@example.test')).toBeInTheDocument();
  });
});

describe('Authenticated dashboard controls', () => {
  it('shows the authenticated email instead of a fake demo user', () => {
    render(<App />);
    expect(screen.getByText('operator@example.test')).toBeInTheDocument();
    expect(screen.queryByText('مدير النظام')).not.toBeInTheDocument();
  });

  it('signs the current user out from the dashboard', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الخروج' }));
    await waitFor(() => expect(authMocks.signOut).toHaveBeenCalledTimes(1));
  });
});
