import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { ArticleCacheService } from '../cache/article-cache.service';
import { ArticleRelationsService } from './article-relations.service';
import { toRevisionView, toSummaryView, toView } from './article.views';
import { Article } from './article.entity';
import { ArticlesService } from './articles.service';
import {
  ArticlePageView,
  ArticleView,
  CreateArticleDto,
  ListArticlesQuery,
  RevisionView,
  UpdateArticleDto,
} from './dto/article.dto';

@ApiTags('articles')
@Controller('articles')
export class ArticlesController {
  constructor(
    private readonly articles: ArticlesService,
    private readonly relations: ArticleRelationsService,
    private readonly cache: ArticleCacheService,
  ) {}

  // ---------- public reads ----------

  @Get()
  @ApiOkResponse({ type: ArticlePageView })
  async list(@Query() query: ListArticlesQuery): Promise<ArticlePageView> {
    const { items, nextCursor } = await this.articles.listPublished(query);
    // Two batch queries for the whole page instead of two per article.
    const [authors, tags] = await Promise.all([
      this.relations.authorsByIds(items.map((a) => a.authorId)),
      this.relations.tagsByArticleIds(items.map((a) => a.id)),
    ]);
    return { items: items.map((a, i) => toSummaryView(a, authors[i], tags[i])), nextCursor };
  }

  @Get('slug/:slug')
  @ApiOkResponse({ type: ArticleView })
  async bySlug(
    @Param('slug') slug: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ArticleView | undefined> {
    let view = await this.cache.get<ArticleView>(slug);
    res.setHeader('X-Cache', view ? 'HIT' : 'MISS');
    if (!view) {
      const article = await this.articles.findPublishedBySlug(slug);
      if (!article) throw new NotFoundException('Article not found');
      view = toView(article, article.author, article.tags);
      await this.cache.set(slug, view);
    }

    // The version changes on every edit, so it works as an ETag with no hashing.
    const etag = `W/"${view.id}-${view.version}"`;
    res.setHeader('ETag', etag);
    // Browsers revalidate after a minute; the CDN may keep it 5 minutes and
    // serve a stale copy for another minute while it refetches.
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=60');
    if (ifNoneMatch === etag) {
      res.status(304);
      return undefined;
    }
    return view;
  }

  // ---------- newsroom (signed in) ----------

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('writer', 'editor')
  @ApiBearerAuth()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateArticleDto): Promise<ArticleView> {
    return this.full(await this.articles.create(user, dto));
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('writer', 'editor')
  @ApiBearerAuth()
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ArticleView> {
    const article = await this.articles.getForStaff(user, id);
    return toView(article, article.author, article.tags);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('writer', 'editor')
  @ApiBearerAuth()
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateArticleDto,
  ): Promise<ArticleView> {
    return this.full(await this.articles.update(user, id, dto));
  }

  @Post(':id/submit')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('writer', 'editor')
  @ApiBearerAuth()
  async submit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ArticleView> {
    return this.full(await this.articles.transition(user, id, 'submit'));
  }

  @Post(':id/publish')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('editor')
  @ApiBearerAuth()
  async publish(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ArticleView> {
    return this.full(await this.articles.transition(user, id, 'publish'));
  }

  @Post(':id/return')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('editor')
  @ApiBearerAuth()
  async sendBack(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ArticleView> {
    return this.full(await this.articles.transition(user, id, 'return'));
  }

  @Get(':id/revisions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('writer', 'editor')
  @ApiBearerAuth()
  @ApiOkResponse({ type: [RevisionView] })
  async revisions(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RevisionView[]> {
    return (await this.articles.revisions(user, id)).map(toRevisionView);
  }

  private async full(article: Article): Promise<ArticleView> {
    const [[author], [tags]] = await Promise.all([
      this.relations.authorsByIds([article.authorId]),
      article.tags ? Promise.resolve([article.tags]) : this.relations.tagsByArticleIds([article.id]),
    ]);
    return toView(article, author, tags);
  }
}
