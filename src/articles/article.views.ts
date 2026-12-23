import { Author } from '../authors/author.entity';
import { Tag } from '../tags/tag.entity';
import { ArticleRevision } from './article-revision.entity';
import { Article } from './article.entity';
import { ArticleSummaryView, ArticleView, RevisionView } from './dto/article.dto';

/** Turn entities into the JSON the API returns, so table changes don't leak into the API. */
export function toSummaryView(article: Article, author: Author | null, tags: Tag[]): ArticleSummaryView {
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    summary: article.summary,
    status: article.status,
    author: { id: article.authorId, name: author?.name ?? 'Unknown' },
    tags: tags.map((t) => ({ slug: t.slug, name: t.name })),
    publishedAt: article.publishedAt ? new Date(article.publishedAt).toISOString() : null,
    version: article.version,
    updatedAt: new Date(article.updatedAt).toISOString(),
  };
}

export function toView(article: Article, author: Author | null, tags: Tag[]): ArticleView {
  return { ...toSummaryView(article, author, tags), body: article.body };
}

export function toRevisionView(revision: ArticleRevision): RevisionView {
  return {
    revisionNumber: revision.revisionNumber,
    change: revision.change,
    title: revision.title,
    editedBy: { id: revision.editedById, name: revision.editedBy?.name ?? 'Unknown' },
    createdAt: revision.createdAt.toISOString(),
  };
}
