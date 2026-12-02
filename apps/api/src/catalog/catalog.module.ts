import { Module } from '@nestjs/common';
import { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  controllers: [CatalogController],
  providers: [SupabaseUserClientFactory, CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
