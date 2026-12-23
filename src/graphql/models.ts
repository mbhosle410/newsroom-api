import { Field, ID, Int, ObjectType } from '@nestjs/graphql';

/**
 * GraphQL types are separate from the database entities, so the public read
 * API only shows published fields and can change independently of the tables.
 */
@ObjectType('Author')
export class AuthorModel {
  @Field(() => ID) id: string;
  @Field() name: string;
}

@ObjectType('Tag')
export class TagModel {
  @Field() slug: string;
  @Field() name: string;
}

@ObjectType('Article')
export class ArticleModel {
  @Field(() => ID) id: string;
  @Field() slug: string;
  @Field() title: string;
  @Field() summary: string;
  @Field() body: string;
  @Field() publishedAt: Date;
  @Field(() => Int) version: number;

  // Not exposed directly; the resolver uses it to load the author.
  authorId: string;
}

@ObjectType('ArticlePage')
export class ArticlePageModel {
  @Field(() => [ArticleModel]) items: ArticleModel[];
  @Field(() => String, { nullable: true, description: 'Pass as `after` for the next page' })
  nextCursor: string | null;
}
