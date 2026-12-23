import { Args, Context, Int, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { ArticlesService } from '../articles/articles.service';
import { TagsService } from '../tags/tags.service';
import { Loaders } from './loaders';
import { ArticleModel, ArticlePageModel, AuthorModel, TagModel } from './models';

interface GqlContext {
  loaders: Loaders;
}

/** Public, read-only GraphQL API for the front end. Published articles only. */
@Resolver(() => ArticleModel)
export class ArticlesResolver {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly tagsService: TagsService,
  ) {}

  @Query(() => ArticleModel, { nullable: true })
  async article(@Args('slug') slug: string): Promise<ArticleModel | null> {
    return (await this.articlesService.findPublishedBySlug(slug)) as ArticleModel | null;
  }

  @Query(() => ArticlePageModel)
  async articles(
    @Args('tag', { nullable: true }) tag?: string,
    @Args('first', { type: () => Int, defaultValue: 10 }) first = 10,
    @Args('after', { nullable: true }) after?: string,
  ): Promise<ArticlePageModel> {
    const { items, nextCursor } = await this.articlesService.listPublished({
      tag,
      cursor: after,
      limit: Math.min(Math.max(first, 1), 50),
    });
    return { items: items as ArticleModel[], nextCursor };
  }

  @Query(() => [TagModel])
  tags(): Promise<TagModel[]> {
    return this.tagsService.list();
  }

  @ResolveField(() => AuthorModel)
  async author(@Parent() article: ArticleModel, @Context() ctx: GqlContext): Promise<AuthorModel> {
    const author = await ctx.loaders.author.load(article.authorId);
    return author ?? { id: article.authorId, name: 'Unknown' };
  }

  @ResolveField('tags', () => [TagModel])
  articleTags(@Parent() article: ArticleModel, @Context() ctx: GqlContext): Promise<TagModel[]> {
    return ctx.loaders.tags.load(article.id);
  }
}
