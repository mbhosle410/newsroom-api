import request from 'supertest';
import { createTestApp, editor, TestApp, writer } from './helpers';

describe('draft, review and publish', () => {
  let t: TestApp;
  let asWriter: string;
  let asEditor: string;

  beforeAll(async () => {
    t = await createTestApp();
    asWriter = `Bearer ${await writer()}`;
    asEditor = `Bearer ${await editor()}`;
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  const create = (body: object = {}) =>
    request(t.http)
      .post('/articles')
      .set('Authorization', asWriter)
      .send({ title: 'Monsoon reaches Mumbai', body: 'First draft', tags: ['Weather', 'Mumbai'], ...body })
      .expect(201)
      .then((r) => r.body);

  it('creates a draft with a slug, tags and revision 1', async () => {
    const article = await create();
    expect(article).toMatchObject({ slug: 'monsoon-reaches-mumbai', status: 'draft', version: 1 });
    expect(article.tags.map((tag: { slug: string }) => tag.slug)).toEqual(['mumbai', 'weather']);
    const revisions = await request(t.http).get(`/articles/${article.id}/revisions`).set('Authorization', asWriter);
    expect(revisions.body.map((r: { change: string }) => r.change)).toEqual(['created']);
  });

  it('gives a second article with the same title a different slug', async () => {
    await create();
    expect((await create()).slug).toBe('monsoon-reaches-mumbai-2');
  });

  it('validates the body', async () => {
    await request(t.http).post('/articles').set('Authorization', asWriter).send({ title: 'x', body: '' }).expect(400);
    await request(t.http)
      .post('/articles')
      .set('Authorization', asWriter)
      .send({ title: 'Fine title', body: 'ok', status: 'published' }) // not allowed to set
      .expect(400);
  });

  it('refuses an edit based on a stale version (lost update)', async () => {
    const article = await create();
    const first = await request(t.http)
      .patch(`/articles/${article.id}`)
      .set('Authorization', asWriter)
      .send({ version: 1, body: 'Second draft' })
      .expect(200);
    expect(first.body.version).toBe(2);

    const stale = await request(t.http)
      .patch(`/articles/${article.id}`)
      .set('Authorization', asWriter)
      .send({ version: 1, body: 'Overwrites the second draft' })
      .expect(409);
    expect(stale.body.message).toContain('current version is 2');
  });

  it('keeps tags on an edit that does not mention them', async () => {
    const article = await create();
    const edited = await request(t.http)
      .patch(`/articles/${article.id}`)
      .set('Authorization', asWriter)
      .send({ version: 1, title: 'Monsoon arrives early' })
      .expect(200);
    expect(edited.body.tags).toHaveLength(2);
  });

  it('runs the whole workflow and records every step', async () => {
    const article = await create();
    await request(t.http).post(`/articles/${article.id}/submit`).set('Authorization', asWriter).expect(200);

    // The writer can't change it while it's in review.
    await request(t.http)
      .patch(`/articles/${article.id}`)
      .set('Authorization', asWriter)
      .send({ version: 2, body: 'sneaky edit' })
      .expect(403);

    const published = await request(t.http)
      .post(`/articles/${article.id}/publish`)
      .set('Authorization', asEditor)
      .expect(200);
    expect(published.body.status).toBe('published');
    expect(published.body.publishedAt).not.toBeNull();

    // Publishing twice is a conflict, not a silent no-op.
    await request(t.http).post(`/articles/${article.id}/publish`).set('Authorization', asEditor).expect(409);

    const revisions = await request(t.http).get(`/articles/${article.id}/revisions`).set('Authorization', asEditor);
    expect(revisions.body.map((r: { change: string }) => r.change)).toEqual(['created', 'submitted', 'published']);
    expect(revisions.body.map((r: { revisionNumber: number }) => r.revisionNumber)).toEqual([1, 2, 3]);
  });

  it('lets an editor send an article back to draft', async () => {
    const article = await create();
    await request(t.http).post(`/articles/${article.id}/submit`).set('Authorization', asWriter).expect(200);
    const back = await request(t.http).post(`/articles/${article.id}/return`).set('Authorization', asEditor).expect(200);
    expect(back.body.status).toBe('draft');
  });

  it('serializes concurrent edits: exactly one of two saves on the same version wins', async () => {
    const article = await create();
    const edit = (body: string) =>
      request(t.http).patch(`/articles/${article.id}`).set('Authorization', asWriter).send({ version: 1, body });
    const statuses = (await Promise.all([edit('A'), edit('B')])).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('returns 404 for an unknown article and 400 for a bad ID', async () => {
    await request(t.http)
      .get('/articles/00000000-0000-4000-8000-000000000000')
      .set('Authorization', asEditor)
      .expect(404);
    await request(t.http).get('/articles/not-a-uuid').set('Authorization', asEditor).expect(400);
  });
});
