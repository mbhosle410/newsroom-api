import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { APP_CONFIG, AppConfig } from '../config/configuration';
import { REDIS } from './redis.provider';

/**
 * Cache-aside for published articles:
 *   read:   try Redis -> on a miss read Postgres, then store the result in Redis
 *   change: delete the key after the database transaction commits
 *
 * Redis errors are logged and treated as a miss. The database is the source of
 * truth, so a cache outage makes reads slower, never wrong or failed.
 */
@Injectable()
export class ArticleCacheService {
  private readonly log = new Logger(ArticleCacheService.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  static key(slug: string): string {
    return `article:slug:${slug}`;
  }

  async get<T>(slug: string): Promise<T | null> {
    if (!this.config.cache.enabled) return null;
    try {
      const raw = await this.redis.get(ArticleCacheService.key(slug));
      return raw ? (JSON.parse(raw) as T) : null;
    } catch (error) {
      this.log.warn(`cache read failed: ${(error as Error).message}`);
      return null;
    }
  }

  async set(slug: string, value: unknown): Promise<void> {
    if (!this.config.cache.enabled) return;
    try {
      await this.redis.set(ArticleCacheService.key(slug), JSON.stringify(value), 'EX', this.config.cache.ttlSeconds);
    } catch (error) {
      this.log.warn(`cache write failed: ${(error as Error).message}`);
    }
  }

  async invalidate(slug: string): Promise<void> {
    try {
      await this.redis.del(ArticleCacheService.key(slug));
    } catch (error) {
      // The TTL still expires the stale entry, so this is a warning, not a failure.
      this.log.warn(`cache delete failed for ${slug}: ${(error as Error).message}`);
    }
  }
}
