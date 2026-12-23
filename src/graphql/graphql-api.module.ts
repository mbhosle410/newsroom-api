import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import depthLimit from 'graphql-depth-limit';
import { ArticlesModule } from '../articles/articles.module';
import { TagsModule } from '../tags/tags.module';
import { ArticlesResolver } from './articles.resolver';
import { LoadersFactory } from './loaders';

/** Deeper queries are refused before they run, so one request can't make the server do unbounded work. */
export const MAX_QUERY_DEPTH = 5;

@Module({ imports: [ArticlesModule], providers: [LoadersFactory], exports: [LoadersFactory] })
class LoadersModule {}

@Module({
  imports: [
    ArticlesModule,
    TagsModule,
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [LoadersModule],
      inject: [LoadersFactory],
      useFactory: (loaders: LoadersFactory) => ({
        autoSchemaFile: true, // build the schema from the TypeScript classes
        sortSchema: true,
        validationRules: [depthLimit(MAX_QUERY_DEPTH)],
        context: ({ req }: { req: unknown }) => ({ req, loaders: loaders.create() }),
      }),
    }),
  ],
  providers: [ArticlesResolver],
})
export class GraphqlApiModule {}
