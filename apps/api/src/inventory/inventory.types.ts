export type InventoryMovementType =
  | 'opening_balance'
  | 'receipt'
  | 'return'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'waste';

export interface InventoryQuantityChange {
  movementType: InventoryMovementType;
  quantityDelta: number;
}
