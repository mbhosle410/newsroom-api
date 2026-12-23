import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { createLocalJWKSet, exportJWK, generateKeyPair, JWK, SignJWT } from 'jose';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { KEY_RESOLVER } from '../src/auth/jwks.provider';
import { REDIS } from '../src/cache/redis.provider';
import { setupApp } from '../src/setup-app';

export const ISSUER = 'http://keycloak.test/realms/newsroom';
export const AUDIENCE = 'newsroom-api';

type KeyPair = Awaited<ReturnType<typeof generateKeyPair>>;
let signingKeys: Promise<{ keys: KeyPair; jwk: JWK }> | undefined;

/** A test RSA key pair, standing in for Keycloak's signing key. */
function testKeys() {
  signingKeys ??= (async () => {
    const keys = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
    return { keys, jwk };
  })();
  return signingKeys;
}

export interface TokenOptions {
  sub?: string;
  name?: string;
  roles?: string[];
  issuer?: string;
  audience?: string;
  expiresIn?: string;
  privateKey?: KeyPair["privateKey"];
}

/** Signs an access token shaped like Keycloak's. */
export async function token(options: TokenOptions = {}): Promise<string> {
  const { keys } = await testKeys();
  return new SignJWT({
    name: options.name ?? 'Test User',
    email: `${options.sub ?? 'user'}@example.com`,
    realm_access: { roles: options.roles ?? ['writer'] },
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject(options.sub ?? 'user-1')
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? '5m')
    .sign(options.privateKey ?? keys.privateKey);
}

export const writer = (sub = 'writer-1', name = 'Asha Writer') => token({ sub, name, roles: ['writer'] });
export const editor = (sub = 'editor-1', name = 'Ravi Editor') => token({ sub, name, roles: ['editor'] });

export interface TestApp {
  app: INestApplication;
  http: ReturnType<INestApplication['getHttpServer']>;
  dataSource: DataSource;
  redis: Redis;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

/** The real AppModule, with Keycloak's key download replaced by the test key. */
export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  Object.assign(process.env, {
    OIDC_ISSUER: ISSUER,
    OIDC_AUDIENCE: AUDIENCE,
    THROTTLE_LIMIT: '10000',
    CACHE_ENABLED: 'true',
    ...env,
  });
  const { jwk } = await testKeys();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(KEY_RESOLVER)
    .useValue(createLocalJWKSet({ keys: [jwk] }))
    .compile();
  const app = setupApp(moduleRef.createNestApplication({ logger: ['error'] }));
  await app.init();

  const dataSource = app.get<DataSource>(getDataSourceToken());
  const redis = app.get<Redis>(REDIS);
  return {
    app,
    http: app.getHttpServer(),
    dataSource,
    redis,
    reset: async () => {
      await dataSource.query('TRUNCATE outbox_events, article_revisions, article_tags, articles, tags, authors RESTART IDENTITY CASCADE');
      await redis.flushdb();
    },
    close: () => app.close(),
  };
}
