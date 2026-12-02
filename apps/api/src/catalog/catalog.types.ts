export type CatalogVertical = 'restaurant' | 'retail';

export interface ProductCursor {
  createdAt: string;
  id: string;
  tenantId: string;
  vertical: CatalogVertical;
  search: string;
  includeInactive: boolean;
}
