import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import { ArticleRelationsService } from '../articles/article-relations.service';
import { Author } from '../authors/author.entity';
import { Tag } from '../tags/tag.entity';

export interface Loaders {
  author: DataLoader<string, Author | null>;
  tags: DataLoader<string, Tag[]>;
}

/**
 * The N+1 fix. Asking for 20 articles with their authors would run 1 query for
 * the articles and 20 for the authors. DataLoader collects every author ID
 * requested in the same tick and runs one `WHERE id IN (...)` query instead.
 *
 * Loaders are created per request, so one user's cached results never leak
 * into another user's request.
 */
@Injectable()
export class LoadersFactory {
  constructor(private readonly relations: ArticleRelationsService) {}

  create(): Loaders {
    return {
      author: new DataLoader((ids) => this.relations.authorsByIds(ids)),
      tags: new DataLoader((ids) => this.relations.tagsByArticleIds(ids)),
    };
  }
}
