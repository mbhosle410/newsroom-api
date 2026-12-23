/**
 * All settings come from environment variables. `loadConfig` fails fast at
 * startup if a required one is missing, instead of failing on the first request.
 */
export interface AppConfig {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  oidc: { issuer: string; audience: string; jwksUri: string };
  cache: { enabled: boolean; ttlSeconds: number };
  throttle: { limit: number; ttlMs: number };
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const issuer = required(env, 'OIDC_ISSUER').replace(/\/$/, '');
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: required(env, 'DATABASE_URL'),
    redisUrl: required(env, 'REDIS_URL'),
    oidc: {
      issuer,
      audience: env.OIDC_AUDIENCE ?? 'newsroom-api',
      // Inside Docker the API reaches Keycloak at keycloak:8080, while tokens say
      // localhost:8080. So the key URL can differ from the issuer.
      jwksUri: env.OIDC_JWKS_URI || `${issuer}/protocol/openid-connect/certs`,
    },
    cache: {
      enabled: (env.CACHE_ENABLED ?? 'true') !== 'false',
      ttlSeconds: Number(env.CACHE_TTL_SECONDS ?? 300),
    },
    throttle: {
      limit: Number(env.THROTTLE_LIMIT ?? 120),
      ttlMs: Number(env.THROTTLE_TTL_MS ?? 60_000),
    },
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
