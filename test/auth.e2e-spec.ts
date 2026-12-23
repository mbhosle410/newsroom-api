import { generateKeyPair } from 'jose';
import request from 'supertest';
import { createTestApp, editor, TestApp, token, writer } from './helpers';

const draft = { title: 'Auth test article', body: 'Body text' };

describe('sign-in and roles', () => {
  let t: TestApp;
  beforeAll(async () => (t = await createTestApp()));
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('needs a Bearer token to write', async () => {
    await request(t.http).post('/articles').send(draft).expect(401);
  });

  it.each([
    ['another issuer', { issuer: 'http://evil.example/realms/newsroom' }],
    ['another audience', { audience: 'some-other-app' }],
    ['an expired token', { expiresIn: '-1m' }],
  ])('rejects %s', async (_, options) => {
    const bad = await token(options);
    await request(t.http).post('/articles').set('Authorization', `Bearer ${bad}`).send(draft).expect(401);
  });

  it('rejects a token signed with a key Keycloak never published', async () => {
    const { privateKey } = await generateKeyPair('RS256');
    const forged = await token({ privateKey });
    await request(t.http).post('/articles').set('Authorization', `Bearer ${forged}`).send(draft).expect(401);
  });

  it('refuses a signed-in user with neither role', async () => {
    const reader = await token({ roles: ['offline_access'] });
    await request(t.http).post('/articles').set('Authorization', `Bearer ${reader}`).send(draft).expect(403);
  });

  it('lets a writer create but not publish', async () => {
    const auth = `Bearer ${await writer()}`;
    const created = await request(t.http).post('/articles').set('Authorization', auth).send(draft).expect(201);
    await request(t.http).post(`/articles/${created.body.id}/submit`).set('Authorization', auth).expect(200);
    await request(t.http).post(`/articles/${created.body.id}/publish`).set('Authorization', auth).expect(403);
  });

  it('hides one writer’s draft from another writer, but not from an editor', async () => {
    const created = await request(t.http)
      .post('/articles')
      .set('Authorization', `Bearer ${await writer('writer-1')}`)
      .send(draft)
      .expect(201);
    await request(t.http)
      .get(`/articles/${created.body.id}`)
      .set('Authorization', `Bearer ${await writer('writer-2', 'Other Writer')}`)
      .expect(403);
    await request(t.http).get(`/articles/${created.body.id}`).set('Authorization', `Bearer ${await editor()}`).expect(200);
  });

  it('creates the author on first sign-in and keeps their name current', async () => {
    const auth1 = `Bearer ${await writer('writer-9', 'Old Name')}`;
    await request(t.http).post('/articles').set('Authorization', auth1).send(draft).expect(201);
    const auth2 = `Bearer ${await writer('writer-9', 'New Name')}`;
    const second = await request(t.http).post('/articles').set('Authorization', auth2).send(draft).expect(201);
    expect(second.body.author.name).toBe('New Name');
    const [{ count }] = await t.dataSource.query('SELECT count(*)::int AS count FROM authors');
    expect(count).toBe(1);
  });
});
