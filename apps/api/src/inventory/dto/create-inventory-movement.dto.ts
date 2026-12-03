import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import type { CatalogVertical } from '../../catalog/catalog.types';

export type InventoryMovementInputType =
  | 'opening_balance'
  | 'receipt'
  | 'return'
  | 'adjustment'
  | 'waste';

export class CreateInventoryMovementDto {
  @IsUUID()
  branchId!: string;

  @IsIn(['restaurant', 'retail'])
  vertical!: CatalogVertical;

  @IsUUID()
  productId!: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsIn(['opening_balance', 'receipt', 'return', 'adjustment', 'waste'])
  movementType!: InventoryMovementInputType;

  @ValidateIf((dto: CreateInventoryMovementDto) => dto.movementType === 'adjustment')
  @IsIn(['in', 'out'])
  direction?: 'in' | 'out';

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3, allowNaN: false, allowInfinity: false })
  @Min(0.001)
  @Max(1_000_000_000)
  quantity!: number;

  @IsUUID()
  idempotencyKey!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 500)
  notes?: string;
}
