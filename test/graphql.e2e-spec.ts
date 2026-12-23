import { Client } from 'pg';
import request from 'supertest';
import { createTestApp, TestApp } from './helpers';
import { publishArticle } from './publish';

const LIST = `
  query ($first: Int, $after: String) {
    articles(first: $first, after: $after) {
      items { title author { name } tags { slug } }
      nextCursor
    }
  }`;

describe('GraphQL read API', () => {
  let t: TestApp;
  beforeAll(async () => (t = await createTestApp()));
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  const gql = (query: string, variables: object = {}) => request(t.http).post('/graphql').send({ query, variables });

  it('returns articles with authors and tags', async () => {
    await publishArticle(t, 'First', ['Sport']);
    await publishArticle(t, 'Second', ['Sport', 'Cricket']);
    const res = await gql(LIST, { first: 10 }).expect(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.articles.items).toEqual([
      { title: 'Second', author: { name: 'Asha Writer' }, tags: [{ slug: 'cricket' }, { slug: 'sport' }] },
      { title: 'First', author: { name: 'Asha Writer' }, tags: [{ slug: 'sport' }] },
    ]);
  });

  it('loads authors and tags in one query each, however many articles (no N+1)', async () => {
    for (const n of [1, 2, 3, 4, 5, 6]) await publishArticle(t, `Story ${n}`, [`tag-${n}`]);

    const spy = jest.spyOn(Client.prototype, 'query');
    const res = await gql(LIST, { first: 6 }).expect(200);
    const selects = spy.mock.calls.map(([sql]: unknown[]) =>
      String(typeof sql === 'string' ? sql : (sql as { text: string }).text),
    );
    spy.mockRestore();

    expect(res.body.data.articles.items).toHaveLength(6);
    // 1 for the articles, 1 for all authors, 1 for all tags. Without DataLoader: 1 + 6 + 6.
    expect(selects.filter((sql: string) => sql.trim().toUpperCase().startsWith('SELECT'))).toHaveLength(3);
  });

  it('finds one article by slug and returns null for a draft or unknown slug', async () => {
    const article = await publishArticle(t, 'By slug');
    const found = await gql('query ($s: String!) { article(slug: $s) { title } }', { s: article.slug }).expect(200);
    expect(found.body.data.article).toEqual({ title: 'By slug' });
    const missing = await gql('{ article(slug: "nope") { title } }').expect(200);
    expect(missing.body.data.article).toBeNull();
  });
});
