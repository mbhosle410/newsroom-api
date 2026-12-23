import request from 'supertest';
import { editor, TestApp, writer } from './helpers';

/** Creates an article and takes it all the way to published. */
export async function publishArticle(t: TestApp, title: string, tags: string[] = []) {
  const asWriter = `Bearer ${await writer()}`;
  const asEditor = `Bearer ${await editor()}`;
  const { body } = await request(t.http)
    .post('/articles')
    .set('Authorization', asWriter)
    .send({ title, body: `Body of ${title}`, summary: `About ${title}`, tags })
    .expect(201);
  await request(t.http).post(`/articles/${body.id}/submit`).set('Authorization', asWriter).expect(200);
  const published = await request(t.http).post(`/articles/${body.id}/publish`).set('Authorization', asEditor).expect(200);
  return published.body as { id: string; slug: string; version: number; title: string };
}
