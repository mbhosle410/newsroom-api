import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { errors, JWTPayload, jwtVerify, JWTVerifyGetKey } from 'jose';
import { APP_CONFIG, AppConfig } from '../config/configuration';
import { AuthUser, Role } from './auth.types';
import { KEY_RESOLVER } from './jwks.provider';

interface KeycloakClaims extends JWTPayload {
  name?: string;
  preferred_username?: string;
  email?: string;
  realm_access?: { roles?: string[] };
}

const KNOWN_ROLES: Role[] = ['writer', 'editor'];

/**
 * Checks the Bearer token: signature (against Keycloak's public keys), expiry,
 * issuer and audience. The API never sees a password; it only trusts tokens
 * Keycloak signed for it.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(KEY_RESOLVER) private readonly keys: JWTVerifyGetKey,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Missing Bearer token');

    let claims: KeycloakClaims;
    try {
      const result = await jwtVerify<KeycloakClaims>(header.slice(7), this.keys, {
        issuer: this.config.oidc.issuer,
        audience: this.config.oidc.audience,
        algorithms: ['RS256'],
      });
      claims = result.payload;
    } catch (error) {
      const reason = error instanceof errors.JWTExpired ? 'Token expired' : 'Invalid token';
      throw new UnauthorizedException(reason);
    }

    const user: AuthUser = {
      sub: claims.sub!,
      name: claims.name ?? claims.preferred_username ?? 'Unknown',
      email: claims.email ?? null,
      roles: (claims.realm_access?.roles ?? []).filter((r): r is Role => KNOWN_ROLES.includes(r as Role)),
    };
    request.user = user;
    return true;
  }
}
