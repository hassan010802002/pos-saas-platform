// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantWorkspaceGate } from './tenant-workspace-gate';

const authMocks = vi.hoisted(() => ({
  accessToken: 'signed-test-access-token',
}));

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ session: { access_token: authMocks.accessToken } }),
}));

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

const membership = {
  id: 'membership-1',
  tenant_id: 'tenant-1',
  role: 'owner',
  status: 'active',
  tenant: {
    id: 'tenant-1',
    name: 'Example Group',
    slug: 'example-group',
    status: 'trialing',
    enabled_verticals: ['restaurant'],
  },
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
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.restoreAllMocks();
  authMocks.accessToken = 'signed-test-access-token';
});

describe('TenantWorkspaceGate', () => {
  it('shows the atomic first-tenant setup form when the user has no memberships', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <TenantWorkspaceGate>
        <p>Workspace loaded</p>
      </TenantWorkspaceGate>,
    );

    expect(
      await screen.findByRole('heading', { name: 'أنشئ مساحة عمل شركتك' }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/api/v1/tenants',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer signed-test-access-token',
        }),
      }),
    );
    expect(screen.queryByText('Workspace loaded')).not.toBeInTheDocument();
  });

  it('creates the tenant through the API and unlocks the workspace only after it is listed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(
        jsonResponse({ tenantId: 'tenant-1', defaultBranchId: 'branch-1' }, true, 201),
      )
      .mockResolvedValueOnce(jsonResponse([membership]));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <TenantWorkspaceGate>
        <p>Workspace loaded</p>
      </TenantWorkspaceGate>,
    );

    await screen.findByRole('heading', { name: 'أنشئ مساحة عمل شركتك' });
    fireEvent.change(screen.getByLabelText('اسم الشركة'), {
      target: { value: 'Example Group' },
    });
    fireEvent.change(screen.getByLabelText('المعرّف المختصر (بالإنجليزية)'), {
      target: { value: 'example-group' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء مساحة العمل' }));

    expect(await screen.findByText('Workspace loaded')).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[1][0]).toBe('http://localhost:3000/api/v1/tenants');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({
        name: 'Example Group',
        slug: 'example-group',
        branchName: 'الفرع الرئيسي',
        branchCode: 'MAIN',
        enabledVerticals: ['restaurant'],
      }),
    });
  });
});
