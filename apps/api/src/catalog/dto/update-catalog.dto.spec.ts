import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateCategoryDto } from './update-category.dto';
import { UpdateProductDto } from './update-product.dto';

describe('catalog update DTO null handling', () => {
  it('rejects null for non-nullable category fields', async () => {
    const dto = plainToInstance(UpdateCategoryDto, {
      name: null,
      isActive: null,
    });
    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['name', 'isActive']),
    );
  });

  it('allows null only for nullable category fields', async () => {
    const dto = plainToInstance(UpdateCategoryDto, {
      description: null,
      parentId: null,
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects null for non-nullable product fields', async () => {
    const dto = plainToInstance(UpdateProductDto, {
      name: null,
      unitCode: null,
      trackInventory: null,
    });
    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['name', 'unitCode', 'trackInventory']),
    );
  });

  it('allows null to clear nullable product fields', async () => {
    const dto = plainToInstance(UpdateProductDto, {
      description: null,
      sku: null,
      barcode: null,
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });
});
