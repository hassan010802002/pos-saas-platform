import { Module } from '@nestjs/common';
import { SupabaseUserClientFactory } from '../tenants/supabase-user-client.factory';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

@Module({
  controllers: [InventoryController],
  providers: [SupabaseUserClientFactory, InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
