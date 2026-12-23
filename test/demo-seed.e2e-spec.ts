import request from 'supertest';
import { seedDemo } from '../src/database/demo-seed';
import { createTestApp, TestApp } from './helpers';
import { publishArticle } from './publish';

describe('demo seed for the hosted demo', () => {
  let t: TestApp;
  beforeAll(async () => (t = await createTestApp()));
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('fills an empty newsroom once, and the articles read back over REST and GraphQL', async () => {
    expect(await seedDemo(process.env.DATABASE_URL!)).toBe(8);
    expect(await seedDemo(process.env.DATABASE_URL!)).toBe(0); // a restart adds nothing

    const page = await request(t.http).get('/articles').query({ limit: 20 }).expect(200);
    expect(page.body.items).toHaveLength(8);
    expect(page.body.items[0].slug).toBe('metro-line-opens-early'); // newest first

    const gql = await request(t.http)
      .post('/graphql')
      .send({ query: '{ articles(first: 3, tag: "city") { items { title author { name } tags { slug } } } }' })
      .expect(200);
    expect(gql.body.errors).toBeUndefined();
    for (const a of gql.body.data.articles.items) expect(a.tags.map((tag: { slug: string }) => tag.slug)).toContain('city');
  });

  it('leaves a newsroom that already has published articles alone', async () => {
    await publishArticle(t, 'A real story');
    expect(await seedDemo(process.env.DATABASE_URL!)).toBe(0);
    const page = await request(t.http).get('/articles').expect(200);
    expect(page.body.items.map((a: { title: string }) => a.title)).toEqual(['A real story']);
  });

  it('works again after the articles were deleted, reusing the demo authors and tags', async () => {
    await seedDemo(process.env.DATABASE_URL!);
    await t.dataSource.query('TRUNCATE article_revisions, article_tags, articles CASCADE');
    expect(await seedDemo(process.env.DATABASE_URL!)).toBe(8);
  });
});
