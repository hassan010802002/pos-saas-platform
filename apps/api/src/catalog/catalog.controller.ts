import {
  Inject,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { CatalogService } from './catalog.service';
// DTO classes are imported as values on purpose: with `isolatedModules` a
// type-only import is elided from the emitted JavaScript, and
// `emitDecoratorMetadata` then serialises the `@Body()` / `@Query()` parameter
// type as `Function` instead of the DTO class. The global ValidationPipe would
// validate against that non-DTO metatype and reject every payload with
// "an unknown value was passed to the validate function".
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { CreateProductVariantDto } from './dto/create-product-variant.dto';
import { ListCatalogDto } from './dto/list-catalog.dto';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller({ path: 'tenants/:tenantId/catalog', version: '1' })
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get('categories')
  listCategories(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: ListCatalogDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.listCategories(tenantId, request.accessToken!, filters);
  }

  @Post('categories')
  @ApiCreatedResponse({
    description: 'Creates a tenant-scoped catalog category.',
  })
  createCategory(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body() dto: CreateCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.createCategory(tenantId, request.accessToken!, dto);
  }

  @Patch('categories/:categoryId')
  updateCategory(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Param('categoryId', new ParseUUIDPipe()) categoryId: string,
    @Body() dto: UpdateCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.updateCategory(tenantId, categoryId, request.accessToken!, dto);
  }

  @Get('products')
  listProducts(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query() filters: ListCatalogDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.listProducts(tenantId, request.accessToken!, filters);
  }

  @Post('products')
  @ApiCreatedResponse({
    description: 'Creates a tenant-scoped catalog product.',
  })
  createProduct(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body() dto: CreateProductDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.createProduct(tenantId, request.accessToken!, dto);
  }

  @Patch('products/:productId')
  updateProduct(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Body() dto: UpdateProductDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.updateProduct(tenantId, productId, request.accessToken!, dto);
  }

  @Post('products/:productId/variants')
  @ApiCreatedResponse({
    description: 'Creates a product variant under the same tenant.',
  })
  createVariant(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Body() dto: CreateProductVariantDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.createVariant(tenantId, productId, request.accessToken!, dto);
  }
}
