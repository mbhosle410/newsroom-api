import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Author } from '../authors/author.entity';
import { Tag } from '../tags/tag.entity';

/**
 * Batch loaders for an article's author and tags: one query for many articles.
 * REST list endpoints call them directly; GraphQL wraps them in DataLoader.
 */
@Injectable()
export class ArticleRelationsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Authors in the same order as `ids` (DataLoader requires that). */
  async authorsByIds(ids: readonly string[]): Promise<(Author | null)[]> {
    const rows = await this.dataSource.getRepository(Author).findBy({ id: In([...ids]) });
    const byId = new Map(rows.map((a) => [a.id, a]));
    return ids.map((id) => byId.get(id) ?? null);
  }

  /** Tags for each article, in the same order as `articleIds`. */
  async tagsByArticleIds(articleIds: readonly string[]): Promise<Tag[][]> {
    const rows: Array<Tag & { article_id: string }> = await this.dataSource.query(
      `SELECT at.article_id, t.id, t.slug, t.name
         FROM article_tags at
         JOIN tags t ON t.id = at.tag_id
        WHERE at.article_id = ANY($1)
        ORDER BY t.slug`,
      [articleIds],
    );
    const grouped = new Map<string, Tag[]>(articleIds.map((id) => [id, []]));
    for (const { article_id, ...tag } of rows) grouped.get(article_id)?.push(tag as Tag);
    return articleIds.map((id) => grouped.get(id) ?? []);
  }
}
