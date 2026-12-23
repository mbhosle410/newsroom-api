import request from 'supertest';
import { ArticleCacheService } from '../src/cache/article-cache.service';
import { createTestApp, editor, TestApp, writer } from './helpers';
import { publishArticle } from './publish';

describe('public reads, cache and pagination', () => {
  let t: TestApp;
  beforeAll(async () => (t = await createTestApp()));
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('pages through published articles, newest first, with no gaps or repeats', async () => {
    for (const n of [1, 2, 3, 4, 5]) await publishArticle(t, `Story ${n}`);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string | number> = { limit: 2 };
      if (cursor) query.cursor = cursor;
      const page = await request(t.http).get('/articles').query(query).expect(200);
      seen.push(...page.body.items.map((a: { title: string }) => a.title));
      cursor = page.body.nextCursor;
    } while (cursor);

    expect(seen).toEqual(['Story 5', 'Story 4', 'Story 3', 'Story 2', 'Story 1']);
  });

  it('filters by tag and leaves drafts out', async () => {
    await publishArticle(t, 'Rain in Pune', ['Weather']);
    await publishArticle(t, 'Election results', ['Politics']);
    await request(t.http)
      .post('/articles')
      .set('Authorization', `Bearer ${await writer()}`)
      .send({ title: 'Unpublished weather draft', body: 'x', tags: ['Weather'] })
      .expect(201);

    const page = await request(t.http).get('/articles').query({ tag: 'weather' }).expect(200);
    expect(page.body.items.map((a: { title: string }) => a.title)).toEqual(['Rain in Pune']);
    expect(page.body.items[0].tags).toEqual([{ slug: 'weather', name: 'Weather' }]);
  });

  it('rejects a cursor it did not issue', async () => {
    await request(t.http).get('/articles').query({ cursor: 'garbage' }).expect(400);
  });

  it('serves a published article from Redis after the first read', async () => {
    const article = await publishArticle(t, 'Cached story');
    const first = await request(t.http).get(`/articles/slug/${article.slug}`).expect(200);
    expect(first.headers['x-cache']).toBe('MISS');
    const second = await request(t.http).get(`/articles/slug/${article.slug}`).expect(200);
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body).toEqual(first.body);

    const ttl = await t.redis.ttl(ArticleCacheService.key(article.slug));
    expect(ttl).toBeGreaterThan(0);
    expect(first.headers['cache-control']).toContain('s-maxage=300');
  });

  it('answers 304 when the ETag still matches', async () => {
    const article = await publishArticle(t, 'ETag story');
    const first = await request(t.http).get(`/articles/slug/${article.slug}`).expect(200);
    await request(t.http).get(`/articles/slug/${article.slug}`).set('If-None-Match', first.headers.etag).expect(304);
  });

  it('clears the cache when an editor corrects a published article', async () => {
    const article = await publishArticle(t, 'Typo in headlne');
    await request(t.http).get(`/articles/slug/${article.slug}`).expect(200); // now cached

    await request(t.http)
      .patch(`/articles/${article.id}`)
      .set('Authorization', `Bearer ${await editor()}`)
      .send({ version: article.version, title: 'Typo in headline' })
      .expect(200);

    const after = await request(t.http).get(`/articles/slug/${article.slug}`).expect(200);
    expect(after.headers['x-cache']).toBe('MISS');
    expect(after.body.title).toBe('Typo in headline');
  });

  it('does not show drafts by slug', async () => {
    const draft = await request(t.http)
      .post('/articles')
      .set('Authorization', `Bearer ${await writer()}`)
      .send({ title: 'Secret draft', body: 'x' })
      .expect(201);
    await request(t.http).get(`/articles/slug/${draft.body.slug}`).expect(404);
  });

  it('still serves articles when Redis is down', async () => {
    const article = await publishArticle(t, 'Survives Redis outage');
    t.redis.disconnect(); // every Redis call now fails fast
    const res = await request(t.http).get(`/articles/slug/${article.slug}`).expect(200);
    expect(res.headers['x-cache']).toBe('MISS');
    expect((await request(t.http).get('/health').expect(200)).body.status).toBe('degraded');
    await t.redis.connect();
  });
});

describe('metrics', () => {
  let t: TestApp;
  beforeAll(async () => (t = await createTestApp()));
  afterAll(() => t.close());

  it('exposes Prometheus metrics with the route pattern, not the raw URL', async () => {
    await request(t.http).get('/articles/slug/some-slug');
    const res = await request(t.http).get('/metrics').expect(200);
    expect(res.text).toContain('http_request_duration_seconds_bucket');
    expect(res.text).toContain('route="/articles/slug/:slug"');
    expect(res.text).not.toContain('some-slug');
  });
});
