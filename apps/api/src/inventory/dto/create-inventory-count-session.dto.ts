import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import type { CatalogVertical } from '../../catalog/catalog.types';

export class CreateInventoryCountSessionDto {
  @IsUUID()
  branchId!: string;

  @IsIn(['restaurant', 'retail'])
  vertical!: CatalogVertical;

  @IsUUID()
  idempotencyKey!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 500)
  notes?: string;
}
