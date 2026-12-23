import { Global, Module } from '@nestjs/common';
import { ArticleCacheService } from './article-cache.service';
import { redisProvider, RedisShutdown } from './redis.provider';

@Global()
@Module({
  providers: [redisProvider, RedisShutdown, ArticleCacheService],
  exports: [redisProvider, ArticleCacheService],
})
export class CacheModule {}
