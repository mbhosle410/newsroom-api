import { Global, Module } from '@nestjs/common';
import { keyResolverProvider } from './jwks.provider';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

@Global()
@Module({
  providers: [keyResolverProvider, JwtAuthGuard, RolesGuard],
  exports: [keyResolverProvider, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
