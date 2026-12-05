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


describe('product category relationships in product updates', () => {
  it('accepts multiple distinct category ids', async () => {
    const dto = plainToInstance(UpdateProductDto, {
      categoryIds: [
        '4a3b2e1d-6c7f-4a8b-9c0d-1e2f3a4b5c6d',
        '5b4c3d2e-7f8a-4b9c-8d0e-2f3a4b5c6d7e',
      ],
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects duplicate category ids', async () => {
    const categoryId = '4a3b2e1d-6c7f-4a8b-9c0d-1e2f3a4b5c6d';
    const dto = plainToInstance(UpdateProductDto, {
      categoryIds: [categoryId, categoryId],
    });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('categoryIds');
  });

  it('rejects more than 100 category ids', async () => {
    const categoryIds = Array.from({ length: 101 }, (_, index) =>
      `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    );
    const dto = plainToInstance(UpdateProductDto, { categoryIds });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('categoryIds');
  });
});
