/**
 * Runs once before the e2e tests: gets a real PostgreSQL and Redis, then
 * applies the migrations to an empty database.
 *
 * - TEST_DATABASE_URL and TEST_REDIS_URL set (GitHub Actions): use them.
 * - Otherwise: start throwaway containers with Testcontainers.
 */
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import { DataSource } from 'typeorm';
import { runMigrations } from '../src/database/migrate';

export default async function globalSetup() {
  let databaseUrl = process.env.TEST_DATABASE_URL;
  let redisUrl = process.env.TEST_REDIS_URL;
  const containers: Array<{ stop: () => Promise<unknown> }> = [];

  if (!databaseUrl) {
    const pg = await new PostgreSqlContainer('postgres:16-alpine').start();
    containers.push(pg);
    databaseUrl = pg.getConnectionUri();
  }
  if (!redisUrl) {
    const redis = await new RedisContainer('redis:7-alpine').start();
    containers.push(redis);
    redisUrl = redis.getConnectionUrl();
  }
  if (!/test/.test(databaseUrl.split('/').pop() ?? '') && !containers.length) {
    throw new Error('TEST_DATABASE_URL must name a database with "test" in it: the tests wipe it');
  }

  // Start from an empty schema so every run sees exactly the migrations.
  const ds = await new DataSource({ type: 'postgres', url: databaseUrl }).initialize();
  await ds.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await ds.destroy();
  await runMigrations(databaseUrl);

  process.env.DATABASE_URL = databaseUrl;
  process.env.REDIS_URL = redisUrl;
  (globalThis as { __containers?: typeof containers }).__containers = containers;
}
