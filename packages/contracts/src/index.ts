export type BusinessVertical = 'restaurant' | 'retail';
export type SyncOperationStatus = 'pending' | 'processing' | 'synced' | 'conflict' | 'failed';
export type PaymentStatus =
  | 'created'
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'partially_refunded'
  | 'refunded'
  | 'unknown';
export interface TenantContext {
  tenantId: string;
  userId: string;
  branchId?: string;
  verticals: BusinessVertical[];
}
export interface SyncOperation<TPayload = unknown> {
  operationId: string;
  deviceId: string;
  sequence: number;
  operationType: string;
  tenantId: string;
  branchId: string;
  schemaVersion: number;
  baseRevision?: number;
  payload: TPayload;
  createdAt: string;
}
