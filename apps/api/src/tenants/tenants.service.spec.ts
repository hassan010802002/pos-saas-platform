import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TenantsService } from './tenants.service';
import type { SupabaseUserClientFactory } from './supabase-user-client.factory';
import type { CreateTenantDto } from './dto/create-tenant.dto';

const createDto: CreateTenantDto = {
  name: 'Example Store Group',
  slug: 'example-store-group',
  enabledVerticals: ['restaurant', 'retail'],
  branchName: 'Main Branch',
  branchCode: 'MAIN',
};

describe('TenantsService', () => {
  it('lists active memberships using the caller-scoped Supabase client', async () => {
    const membershipRows = [{ id: 'membership-1', tenant_id: 'tenant-1', role: 'owner' }];
    const order = vi.fn().mockResolvedValue({ data: membershipRows, error: null });
    const statusFilter = vi.fn().mockReturnValue({ order });
    const userFilter = vi.fn().mockReturnValue({ eq: statusFilter });
    const select = vi.fn().mockReturnValue({ eq: userFilter });
    const from = vi.fn().mockReturnValue({ select });
    const client = { from };
    const clients = {
      create: vi.fn().mockReturnValue(client),
    } as unknown as SupabaseUserClientFactory;
    const service = new TenantsService(clients);

    await expect(service.listForUser('user-1', 'signed.jwt')).resolves.toEqual(membershipRows);
    expect(clients.create).toHaveBeenCalledWith('signed.jwt');
    expect(from).toHaveBeenCalledWith('tenant_memberships');
    expect(userFilter).toHaveBeenCalledWith('user_id', 'user-1');
    expect(statusFilter).toHaveBeenCalledWith('status', 'active');
  });

  it('creates a tenant using the authenticated caller token and returns only identifiers', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ tenant_id: 'tenant-1', branch_id: 'branch-1' }],
      error: null,
    });
    const clients = {
      create: vi.fn().mockReturnValue({ rpc }),
    } as unknown as SupabaseUserClientFactory;
    const service = new TenantsService(clients);

    await expect(service.createForUser(createDto, 'signed.jwt')).resolves.toEqual({
      tenantId: 'tenant-1',
      defaultBranchId: 'branch-1',
    });
    expect(clients.create).toHaveBeenCalledWith('signed.jwt');
    expect(rpc).toHaveBeenCalledWith('create_tenant_with_owner', {
      p_name: createDto.name,
      p_slug: createDto.slug,
      p_enabled_verticals: createDto.enabledVerticals,
      p_branch_name: createDto.branchName,
      p_branch_code: createDto.branchCode,
    });
  });

  it('maps duplicate tenant slugs to a conflict response', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate key value' },
    });
    const clients = {
      create: vi.fn().mockReturnValue({ rpc }),
    } as unknown as SupabaseUserClientFactory;
    const service = new TenantsService(clients);

    await expect(service.createForUser(createDto, 'signed.jwt')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
