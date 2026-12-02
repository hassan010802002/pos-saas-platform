import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { SupabaseJwtVerifier } from './supabase-jwt-verifier.service';

@Module({
  controllers: [AuthController],
  providers: [SupabaseJwtVerifier],
  exports: [SupabaseJwtVerifier],
})
export class AuthModule {}
