import { Provider } from '@nestjs/common';
import { createRemoteJWKSet, JWTVerifyGetKey } from 'jose';
import { APP_CONFIG, AppConfig } from '../config/configuration';

/**
 * Finds the public key that signed a token. In the app this downloads Keycloak's
 * JWKS (and caches it, refetching when a token has an unknown key ID, which is
 * how key rotation works). Tests replace it with a local key set.
 */
export const KEY_RESOLVER = Symbol('KEY_RESOLVER');

export const keyResolverProvider: Provider = {
  provide: KEY_RESOLVER,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): JWTVerifyGetKey => createRemoteJWKSet(new URL(config.oidc.jwksUri)),
};
