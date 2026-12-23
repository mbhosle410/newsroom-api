import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ArticleStatus } from '../article-status';

export class CreateArticleDto {
  @ApiProperty({ example: 'Monsoon reaches Mumbai two days early' })
  @IsString()
  @Length(3, 200)
  title: string;

  @ApiPropertyOptional({ example: 'The IMD says the rains arrived on June 9.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @ApiProperty({ example: 'The south-west monsoon...' })
  @IsString()
  @MinLength(1)
  @MaxLength(100_000)
  body: string;

  @ApiPropertyOptional({ example: ['Weather', 'Mumbai'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Length(1, 40, { each: true })
  tags?: string[];
}

export class UpdateArticleDto {
  @ApiProperty({ description: 'The version you last read. A stale version gets 409 Conflict.', example: 1 })
  @IsInt()
  @Min(1)
  version: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(3, 200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100_000)
  body?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Length(1, 40, { each: true })
  tags?: string[];
}

export class ListArticlesQuery {
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;

  @ApiPropertyOptional({ description: 'nextCursor from the previous page' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ example: 'weather' })
  @IsOptional()
  @IsString()
  tag?: string;
}

export class AuthorView {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
}

export class TagView {
  @ApiProperty() slug: string;
  @ApiProperty() name: string;
}

export class ArticleSummaryView {
  @ApiProperty() id: string;
  @ApiProperty() slug: string;
  @ApiProperty() title: string;
  @ApiProperty() summary: string;
  @ApiProperty({ enum: ArticleStatus }) status: ArticleStatus;
  @ApiProperty({ type: AuthorView }) author: AuthorView;
  @ApiProperty({ type: [TagView] }) tags: TagView[];
  @ApiProperty({ nullable: true, type: String }) publishedAt: string | null;
  @ApiProperty() version: number;
  @ApiProperty() updatedAt: string;
}

export class ArticleView extends ArticleSummaryView {
  @ApiProperty() body: string;
}

export class ArticlePageView {
  @ApiProperty({ type: [ArticleSummaryView] }) items: ArticleSummaryView[];
  @ApiProperty({ nullable: true, type: String, description: 'Pass as ?cursor= for the next page' })
  nextCursor: string | null;
}

export class RevisionView {
  @ApiProperty() revisionNumber: number;
  @ApiProperty() change: string;
  @ApiProperty() title: string;
  @ApiProperty({ type: AuthorView }) editedBy: AuthorView;
  @ApiProperty() createdAt: string;
}
