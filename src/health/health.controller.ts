import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from '../cache/redis.provider';

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /**
   * Liveness: is the process able to answer at all? Kubernetes restarts the pod
   * if this fails, so it must not depend on Postgres. Otherwise a database
   * outage would restart every pod, which fixes nothing.
   */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Readiness: 503 if Postgres is down, so no traffic is sent here. Redis down only degrades it. */
  @Get()
  async check() {
    const db = await this.dataSource.query('SELECT 1').then(
      () => 'up',
      () => 'down',
    );
    const redis = await this.redis.ping().then(
      () => 'up',
      () => 'down',
    );
    if (db === 'down') throw new ServiceUnavailableException({ status: 'down', db, redis });
    return { status: redis === 'up' ? 'ok' : 'degraded', db, redis };
  }
}
