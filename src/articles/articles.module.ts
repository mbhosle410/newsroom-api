import { Module } from '@nestjs/common';
import { AuthorsModule } from '../authors/authors.module';
import { TagsModule } from '../tags/tags.module';
import { ArticleRelationsService } from './article-relations.service';
import { ArticlesController } from './articles.controller';
import { ArticlesService } from './articles.service';

@Module({
  imports: [AuthorsModule, TagsModule],
  controllers: [ArticlesController],
  providers: [ArticlesService, ArticleRelationsService],
  exports: [ArticlesService, ArticleRelationsService],
})
export class ArticlesModule {}
