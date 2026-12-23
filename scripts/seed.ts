/**
 * Fills the database with published articles for the load test.
 *   DATABASE_URL=postgres://newsroom:newsroom@localhost:5432/newsroom npm run seed -- 500
 */
import '../src/config/load-env';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { ArticleStatus } from '../src/articles/article-status';
import { Article } from '../src/articles/article.entity';
import { Author } from '../src/authors/author.entity';
import { Tag } from '../src/tags/tag.entity';
import { dataSourceOptions } from '../src/database/options';

async function main() {
  const count = Number(process.argv[2] ?? 500);
  const ds = await new DataSource(dataSourceOptions(process.env.DATABASE_URL ?? '')).initialize();
  try {
    const author = await ds.getRepository(Author).save({ keycloakSub: `seed-${Date.now()}`, name: 'Seed Writer', email: null });
    const tags = await ds.getRepository(Tag).save(
      ['Politics', 'Sport', 'Weather', 'Business', 'Culture'].map((name) => ({ name, slug: `${name.toLowerCase()}-${Date.now()}` })),
    );
    const paragraph = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40);
    for (let i = 0; i < count; i++) {
      await ds.getRepository(Article).save({
        slug: `seed-${Date.now()}-${i}`,
        title: `Seeded story ${i}`,
        summary: 'Seeded for the load test',
        body: paragraph.repeat(3),
        status: ArticleStatus.Published,
        authorId: author.id,
        publishedAt: new Date(Date.now() - i * 60_000),
        tags: [tags[i % tags.length]],
      });
    }
    console.log(`seeded ${count} published articles`);
  } finally {
    await ds.destroy();
  }
}

void main();
