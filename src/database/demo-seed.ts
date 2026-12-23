/**
 * Loads a few published articles for the hosted demo, so a visitor sees real
 * data in /articles, /graphql and /docs. Runs after the migrations in the Docker
 * image, but only when DEMO_SEED=true, and only into an empty newsroom: it never
 * touches a database that already has published articles.
 */
import '../config/load-env';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { ArticleStatus } from '../articles/article-status';
import { Article } from '../articles/article.entity';
import { Author } from '../authors/author.entity';
import { Tag } from '../tags/tag.entity';
import { dataSourceOptions } from './options';

const AUTHORS = [
  { keycloakSub: 'demo-asha', name: 'Asha Rao', email: null },
  { keycloakSub: 'demo-vikram', name: 'Vikram Shah', email: null },
];

const TAGS = [
  { slug: 'city', name: 'City' },
  { slug: 'weather', name: 'Weather' },
  { slug: 'tech', name: 'Tech' },
  { slug: 'sport', name: 'Sport' },
];

/** Fictional stories, written for the demo. */
const ARTICLES: { slug: string; title: string; summary: string; tags: string[]; author: number }[] = [
  { slug: 'metro-line-opens-early', title: 'New metro line opens a month early', summary: 'Commuters on the east side get a second line before the festive rush.', tags: ['city'], author: 0 },
  { slug: 'monsoon-arrives-on-time', title: 'Monsoon arrives on time for the first time in three years', summary: 'Forecasters expect normal rainfall across the south through September.', tags: ['weather'], author: 1 },
  { slug: 'lake-cleanup-volunteers', title: 'Volunteers clear two tonnes of plastic from the lake', summary: 'A weekend drive brought out more than 400 residents.', tags: ['city'], author: 0 },
  { slug: 'startup-hiring-rebound', title: 'Startups are hiring backend engineers again', summary: 'Job posts for platform and data roles rose for a third straight quarter.', tags: ['tech'], author: 1 },
  { slug: 'heatwave-advice', title: 'What to do in a heatwave', summary: 'Doctors share simple steps to stay safe when temperatures pass 40 degrees.', tags: ['weather', 'city'], author: 0 },
  { slug: 'cricket-academy-girls', title: 'Local cricket academy fields its first girls team', summary: 'Sixteen players aged 12 to 16 start league games next month.', tags: ['sport'], author: 1 },
  { slug: 'open-source-meetup', title: 'Open-source meetup fills its biggest venue yet', summary: 'Talks covered Postgres, Kafka and running Kubernetes on a budget.', tags: ['tech', 'city'], author: 0 },
  { slug: 'marathon-route-changes', title: 'Marathon route changes to avoid the flyover works', summary: 'The new course is flatter and finishes at the stadium.', tags: ['sport', 'city'], author: 1 },
];

function body(summary: string): string {
  return [
    summary,
    'This is a sample story for the Newsroom API demo. Every article here was published through the same workflow the API offers: a writer drafts it, an editor reviews it, and publishing writes a revision in one transaction.',
    'Read it over REST at /articles/slug/<slug>, or ask GraphQL for several articles with their authors and tags in one request.',
  ].join('\n\n');
}

export async function seedDemo(url: string): Promise<number> {
  const ds = await new DataSource(dataSourceOptions(url)).initialize();
  try {
    const published = await ds.getRepository(Article).countBy({ status: ArticleStatus.Published });
    if (published > 0) return 0;

    return await ds.transaction(async (em) => {
      // Upserts, so a second run after the articles were deleted still works.
      await em.getRepository(Author).upsert(AUTHORS, ['keycloakSub']);
      await em.getRepository(Tag).upsert(TAGS, ['slug']);
      const authors = await Promise.all(AUTHORS.map((a) => em.getRepository(Author).findOneByOrFail({ keycloakSub: a.keycloakSub })));
      const tags = await em.getRepository(Tag).findBy(TAGS.map((t) => ({ slug: t.slug })));
      const bySlug = new Map(tags.map((t) => [t.slug, t]));
      for (const [i, a] of ARTICLES.entries()) {
        await em.getRepository(Article).save({
          slug: a.slug,
          title: a.title,
          summary: a.summary,
          body: body(a.summary),
          status: ArticleStatus.Published,
          authorId: authors[a.author].id,
          publishedAt: new Date(Date.now() - i * 6 * 3_600_000),
          tags: a.tags.map((slug) => bySlug.get(slug)!),
        });
      }
      return ARTICLES.length;
    });
  } finally {
    await ds.destroy();
  }
}

if (require.main === module) {
  if (process.env.DEMO_SEED !== 'true') process.exit(0);
  seedDemo(process.env.DATABASE_URL ?? '')
    .then((n) => console.log(n ? `demo seed: added ${n} published articles` : 'demo seed: newsroom already has articles, skipped'))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
