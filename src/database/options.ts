import { DataSourceOptions } from 'typeorm';
import { ArticleRevision } from '../articles/article-revision.entity';
import { Article } from '../articles/article.entity';
import { Author } from '../authors/author.entity';
import { Tag } from '../tags/tag.entity';
import { OutboxEvent } from '../outbox/outbox-event.entity';
import { Initial1734800000000 } from './migrations/1734800000000-initial';
import { Outbox1734900000000 } from './migrations/1734900000000-outbox';

export const ENTITIES = [Author, Tag, Article, ArticleRevision, OutboxEvent];
export const MIGRATIONS = [Initial1734800000000, Outbox1734900000000];

export function dataSourceOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    // The schema only changes through migrations, never from the entities.
    synchronize: false,
  };
}
