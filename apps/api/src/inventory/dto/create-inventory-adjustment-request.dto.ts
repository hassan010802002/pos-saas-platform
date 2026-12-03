import { Transform, Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import type { CatalogVertical } from '../../catalog/catalog.types';

export class CreateInventoryAdjustmentRequestDto {
  @IsUUID() branchId!: string;
  @IsIn(['restaurant', 'retail']) vertical!: CatalogVertical;
  @IsUUID() productId!: string;
  @IsOptional() @IsUUID() variantId?: string;
  @IsIn(['in', 'out']) direction!: 'in' | 'out';
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3, allowNaN: false, allowInfinity: false })
  @Min(0.001)
  @Max(1_000_000_000)
  quantity!: number;
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 500)
  reason!: string;
  @IsUUID() idempotencyKey!: string;
}
