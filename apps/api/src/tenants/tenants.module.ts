import { Module } from '@nestjs/common';
import { SupabaseUserClientFactory } from './supabase-user-client.factory';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  controllers: [TenantsController],
  providers: [SupabaseUserClientFactory, TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
