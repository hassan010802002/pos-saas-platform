import {
  Inject,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { SupabaseUserClientFactory } from './supabase-user-client.factory';
import type { CreateTenantDto } from './dto/create-tenant.dto';

@Injectable()
export class TenantsService {
  constructor(
    @Inject(SupabaseUserClientFactory) private readonly clients: SupabaseUserClientFactory,
  ) {}

  async listForUser(userId: string, accessToken: string) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase
      .from('tenant_memberships')
      .select(
        `
        id,
        tenant_id,
        role,
        status,
        tenant:tenants!inner ( id, name, slug, status, enabled_verticals ),
        branch_memberships ( branch:branches ( id, code, name, timezone, is_active ) )
      `,
      )
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: true });

    if (error) {
      throw new InternalServerErrorException('Unable to load tenant memberships');
    }

    return data ?? [];
  }

  async createForUser(dto: CreateTenantDto, accessToken: string) {
    const supabase = this.clients.create(accessToken);
    const { data, error } = await supabase.rpc('create_tenant_with_owner', {
      p_name: dto.name,
      p_slug: dto.slug,
      p_enabled_verticals: dto.enabledVerticals,
      p_branch_name: dto.branchName,
      p_branch_code: dto.branchCode,
    });

    if (error) {
      if (error.code === '23505') {
        throw new ConflictException('A tenant or branch with this identifier already exists');
      }
      if (error.code === '22023' || error.code === '23514' || error.code === '22P02') {
        throw new BadRequestException('Tenant details are invalid');
      }
      if (error.code === '28000') {
        throw new UnauthorizedException('Authentication is required to create a tenant');
      }
      if (error.code === '42501') {
        throw new ForbiddenException('The authenticated user is not allowed to create this tenant');
      }
      throw new InternalServerErrorException('Unable to create tenant');
    }

    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.tenant_id || !result?.branch_id) {
      throw new InternalServerErrorException('Tenant creation returned an invalid result');
    }

    return {
      tenantId: result.tenant_id as string,
      defaultBranchId: result.branch_id as string,
    };
  }
}
