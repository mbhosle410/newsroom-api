import { randomUUID } from 'node:crypto';
import { context, propagation } from '@opentelemetry/api';
import { EntityManager } from 'typeorm';
import { Article } from '../articles/article.entity';
import { Author } from '../authors/author.entity';
import { Tag } from '../tags/tag.entity';
import { OutboxEvent } from './outbox-event.entity';

/**
 * The event contract, version 1. Consumers validate this shape. Adding an
 * optional field is fine within v1; renaming or removing one needs v2 on a new
 * topic, so old consumers keep working while they migrate.
 */
export type ArticleEventType = 'ArticlePublished' | 'ArticleUpdated';
export const ARTICLE_EVENT_SCHEMA_VERSION = 1;

export interface ArticleEventV1 {
  eventId: string;
  type: ArticleEventType;
  schemaVersion: 1;
  occurredAt: string;
  article: {
    id: string;
    slug: string;
    title: string;
    summary: string;
    body: string;
    tags: { slug: string; name: string }[];
    author: { id: string; name: string };
    publishedAt: string;
    version: number;
  };
}

/** Writes an event row using the caller's transaction (`manager`). */
export async function recordArticleEvent(
  manager: EntityManager,
  type: ArticleEventType,
  article: Article,
): Promise<OutboxEvent> {
  const author = await manager.findOneByOrFail(Author, { id: article.authorId });
  const tags: Tag[] =
    article.tags ?? (await manager.createQueryBuilder().relation(Article, 'tags').of(article).loadMany());

  const event: ArticleEventV1 = {
    eventId: randomUUID(),
    type,
    schemaVersion: 1,
    occurredAt: new Date().toISOString(),
    article: {
      id: article.id,
      slug: article.slug,
      title: article.title,
      summary: article.summary,
      body: article.body,
      tags: tags.map((t) => ({ slug: t.slug, name: t.name })),
      author: { id: author.id, name: author.name },
      publishedAt: article.publishedAt!.toISOString(),
      version: article.version,
    },
  };

  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier); // empty when tracing is off

  return manager.save(
    manager.create(OutboxEvent, {
      eventId: event.eventId,
      aggregateId: article.id,
      eventType: type,
      schemaVersion: ARTICLE_EVENT_SCHEMA_VERSION,
      payload: event as unknown as Record<string, unknown>,
      traceparent: carrier.traceparent ?? null,
    }),
  );
}
