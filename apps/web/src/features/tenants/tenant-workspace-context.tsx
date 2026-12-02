import { createContext, useContext, type PropsWithChildren } from 'react';

export interface TenantBranch {
  id: string;
  code: string;
  name: string;
  timezone: string;
  is_active: boolean;
}

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  status: string;
  enabled_verticals: Array<'restaurant' | 'retail'>;
}

export interface TenantMembership {
  id: string;
  tenant_id: string;
  role: string;
  status: string;
  tenant: TenantSummary;
  branch_memberships: Array<{ branch: TenantBranch | null }>;
}

interface TenantWorkspaceContextValue {
  memberships: TenantMembership[];
  current: TenantMembership;
  selectTenant: (tenantId: string) => void;
}

const TenantWorkspaceContext = createContext<TenantWorkspaceContextValue | null>(null);

export function TenantWorkspaceProvider({
  value,
  children,
}: PropsWithChildren<{ value: TenantWorkspaceContextValue }>) {
  return (
    <TenantWorkspaceContext.Provider value={value}>
      {children}
    </TenantWorkspaceContext.Provider>
  );
}

export function useTenantWorkspace(): TenantWorkspaceContextValue {
  const value = useContext(TenantWorkspaceContext);
  if (!value) {
    throw new Error('useTenantWorkspace must be used inside TenantWorkspaceProvider');
  }
  return value;
}
