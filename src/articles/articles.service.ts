import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../auth/auth.types';
import { Author } from '../authors/author.entity';
import { AuthorsService } from '../authors/authors.service';
import { ArticleCacheService } from '../cache/article-cache.service';
import { decodeCursor, encodeCursor, InvalidCursorError } from '../common/cursor';
import { isUniqueViolation } from '../common/pg-errors';
import { slugCandidate, slugify } from '../common/slug';
import { recordArticleEvent } from '../outbox/article-events';
import { TagsService } from '../tags/tags.service';
import { ArticleRevision, RevisionChange } from './article-revision.entity';
import { ArticleStatus, InvalidTransitionError, nextStatus, WorkflowAction } from './article-status';
import { Article } from './article.entity';
import { CreateArticleDto, ListArticlesQuery, UpdateArticleDto } from './dto/article.dto';

const CHANGE_FOR: Record<WorkflowAction, RevisionChange> = {
  submit: 'submitted',
  publish: 'published',
  return: 'returned',
};

@Injectable()
export class ArticlesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly authors: AuthorsService,
    private readonly tags: TagsService,
    private readonly cache: ArticleCacheService,
  ) {}

  // ---------- writes ----------

  async create(user: AuthUser, dto: CreateArticleDto): Promise<Article> {
    const base = slugify(dto.title);
    // Two articles can have the same title. The unique constraint on slug is
    // the real guard: on a clash, retry with "-2", "-3"... Each try is its own
    // transaction, because a failed statement aborts a Postgres transaction.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.dataSource.transaction(async (manager) => {
          const author = await this.authors.fromUser(user, manager);
          const article = manager.create(Article, {
            slug: slugCandidate(base, attempt),
            title: dto.title,
            summary: dto.summary ?? '',
            body: dto.body,
            status: ArticleStatus.Draft,
            authorId: author.id,
            tags: await this.tags.resolve(dto.tags ?? [], manager),
          });
          await manager.save(article);
          await this.addRevision(manager, article, author, 'created');
          return article;
        });
      } catch (error) {
        if (!isUniqueViolation(error, 'uq_articles_slug')) throw error;
      }
    }
    throw new ConflictException('Could not find a free slug for this title');
  }

  async update(user: AuthUser, id: string, dto: UpdateArticleDto): Promise<Article> {
    const article = await this.dataSource.transaction(async (manager) => {
      const author = await this.authors.fromUser(user, manager);
      const article = await this.lockArticle(manager, id);

      const isEditor = user.roles.includes('editor');
      if (!isEditor && (article.authorId !== author.id || article.status !== ArticleStatus.Draft)) {
        throw new ForbiddenException('Writers can only edit their own drafts');
      }
      // Optimistic concurrency: the client says which version it edited. If
      // someone saved since, refuse rather than silently overwrite their work.
      if (dto.version !== article.version) {
        throw new ConflictException(`Article changed since version ${dto.version}; current version is ${article.version}`);
      }

      if (dto.title !== undefined) article.title = dto.title;
      if (dto.summary !== undefined) article.summary = dto.summary;
      if (dto.body !== undefined) article.body = dto.body;
      if (dto.tags !== undefined) article.tags = await this.tags.resolve(dto.tags, manager);
      else article.tags = await manager.createQueryBuilder().relation(Article, 'tags').of(article).loadMany();

      await manager.save(article); // @VersionColumn bumps the version
      await this.addRevision(manager, article, author, 'edited');
      // A correction to a live article: other services (search, caches) need to know.
      if (article.status === ArticleStatus.Published) await recordArticleEvent(manager, 'ArticleUpdated', article);
      return article;
    });

    // Clear the cache only after the commit. Clearing it inside the transaction
    // would let a reader re-cache the old row before the new one is visible.
    if (article.status === ArticleStatus.Published) await this.cache.invalidate(article.slug);
    return article;
  }

  async transition(user: AuthUser, id: string, action: WorkflowAction): Promise<Article> {
    const article = await this.dataSource.transaction(async (manager) => {
      const author = await this.authors.fromUser(user, manager);
      const article = await this.lockArticle(manager, id);

      if (action === 'submit' && article.authorId !== author.id && !user.roles.includes('editor')) {
        throw new ForbiddenException('Only the author or an editor can submit this article');
      }
      try {
        article.status = nextStatus(article.status, action);
      } catch (error) {
        if (error instanceof InvalidTransitionError) throw new ConflictException(error.message);
        throw error;
      }
      if (action === 'publish') article.publishedAt = new Date();

      await manager.save(article);
      await this.addRevision(manager, article, author, CHANGE_FOR[action]);
      // Same transaction as the publish: the event exists if and only if the publish committed.
      if (action === 'publish') await recordArticleEvent(manager, 'ArticlePublished', article);
      return article;
    });

    if (action === 'publish') await this.cache.invalidate(article.slug);
    return article;
  }

  // ---------- reads ----------

  /** Staff view of one article in any status: its author or any editor. */
  async getForStaff(user: AuthUser, id: string): Promise<Article> {
    const article = await this.dataSource.getRepository(Article).findOne({ where: { id }, relations: { author: true, tags: true } });
    if (!article) throw new NotFoundException('Article not found');
    if (!user.roles.includes('editor') && article.author.keycloakSub !== user.sub) {
      throw new ForbiddenException('Not your article');
    }
    return article;
  }

  async revisions(user: AuthUser, id: string): Promise<ArticleRevision[]> {
    await this.getForStaff(user, id);
    return this.dataSource.getRepository(ArticleRevision).find({
      where: { articleId: id },
      relations: { editedBy: true },
      order: { revisionNumber: 'ASC' },
    });
  }

  /** Published articles, newest first, one page at a time. */
  async listPublished(query: ListArticlesQuery): Promise<{ items: Article[]; nextCursor: string | null }> {
    const qb = this.dataSource
      .getRepository(Article)
      .createQueryBuilder('a')
      .where('a.status = :status', { status: ArticleStatus.Published })
      .orderBy('a.published_at', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .limit(query.limit + 1); // one extra row tells us whether there is a next page

    if (query.tag) {
      qb.innerJoin('article_tags', 'at', 'at.article_id = a.id').innerJoin('tags', 't', 't.id = at.tag_id AND t.slug = :tag', {
        tag: query.tag,
      });
    }
    if (query.cursor) {
      let cursor;
      try {
        cursor = decodeCursor(query.cursor);
      } catch (error) {
        if (error instanceof InvalidCursorError) throw new BadRequestException(error.message);
        throw error;
      }
      // Row comparison: everything strictly after the last row of the previous page.
      qb.andWhere('(a.published_at, a.id) < (:publishedAt, :id)', cursor);
    }

    const rows = await qb.getMany();
    const items = rows.slice(0, query.limit);
    const last = items[items.length - 1];
    const nextCursor =
      rows.length > query.limit && last ? encodeCursor({ publishedAt: last.publishedAt!.toISOString(), id: last.id }) : null;
    return { items, nextCursor };
  }

  /** A published article by slug, with its author and tags loaded. */
  async findPublishedBySlug(slug: string): Promise<Article | null> {
    return this.dataSource.getRepository(Article).findOne({
      where: { slug, status: ArticleStatus.Published },
      relations: { author: true, tags: true },
    });
  }

  // ---------- helpers ----------

  /** SELECT ... FOR UPDATE: other writers to this row wait until we commit. */
  private async lockArticle(manager: EntityManager, id: string): Promise<Article> {
    const article = await manager.findOne(Article, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!article) throw new NotFoundException('Article not found');
    return article;
  }

  private async addRevision(manager: EntityManager, article: Article, editor: Author, change: RevisionChange) {
    // Safe without a race: we hold the row lock on the article (or just created it).
    const { max } = await manager
      .createQueryBuilder(ArticleRevision, 'r')
      .select('COALESCE(MAX(r.revision_number), 0)', 'max')
      .where('r.article_id = :id', { id: article.id })
      .getRawOne();
    await manager.insert(ArticleRevision, {
      articleId: article.id,
      revisionNumber: Number(max) + 1,
      change,
      title: article.title,
      summary: article.summary,
      body: article.body,
      editedById: editor.id,
    });
  }
}
