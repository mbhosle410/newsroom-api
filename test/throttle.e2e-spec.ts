import request from 'supertest';
import { createTestApp, TestApp } from './helpers';

describe('rate limiting', () => {
  let t: TestApp;
  beforeAll(async () => (t = await createTestApp({ THROTTLE_LIMIT: '3' })));
  afterAll(() => t.close());

  it('answers 429 after the limit, but never limits the health check', async () => {
    for (let i = 0; i < 3; i++) await request(t.http).get('/tags').expect(200);
    const blocked = await request(t.http).get('/tags').expect(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    await request(t.http).get('/health').expect(200);
    await request(t.http).get('/health/live').expect(200);
  });
});
