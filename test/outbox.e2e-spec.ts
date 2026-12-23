import { Registry } from 'prom-client';
import request from 'supertest';
import { OutboxRelay } from '../src/outbox/relay';
import { createTestApp, editor, TestApp } from './helpers';
import { publishArticle } from './publish';

interface SentMessage {
  topic: string;
  key: string;
  value: string;
  headers: Record<string, string>;
}

/** Stands in for a Kafka producer and records what was sent. */
function fakeProducer(options: { failWith?: Error; delayMs?: number } = {}) {
  const sent: SentMessage[] = [];
  return {
    sent,
    async send({ topic, messages }: { topic: string; messages: Array<Omit<SentMessage, 'topic'>> }) {
      if (options.delayMs) await new Promise((r) => setTimeout(r, options.delayMs));
      if (options.failWith) throw options.failWith;
      sent.push(...messages.map((m) => ({ topic, ...m })));
      return [];
    },
  };
}

describe('transactional outbox', () => {
  let t: TestApp;
  beforeAll(async () => (t = await createTestApp()));
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  const events = () =>
    t.dataSource.query(`SELECT event_type, payload, sent_at FROM outbox_events ORDER BY id`) as Promise<
      Array<{ event_type: string; payload: { article: Record<string, unknown> }; sent_at: Date | null }>
    >;

  const relay = (producer: ReturnType<typeof fakeProducer>) =>
    new OutboxRelay(t.dataSource, producer as never, { topic: 'newsroom.articles.v1', batchSize: 10 }, new Registry());

  it('writes ArticlePublished in the publish transaction, with the article’s own author', async () => {
    const article = await publishArticle(t, 'Outbox story', ['Sport']);
    const rows = await events();
    expect(rows).toHaveLength(1);
    expect(rows[0].event_type).toBe('ArticlePublished');
    expect(rows[0].payload.article).toMatchObject({
      id: article.id,
      slug: article.slug,
      version: article.version,
      author: { name: 'Asha Writer' }, // not the editor who pressed publish
      tags: [{ slug: 'sport', name: 'Sport' }],
    });
  });

  it('writes ArticleUpdated for a correction to a live article, and nothing for drafts', async () => {
    const article = await publishArticle(t, 'Correct me');
    await request(t.http)
      .patch(`/articles/${article.id}`)
      .set('Authorization', `Bearer ${await editor()}`)
      .send({ version: article.version, title: 'Corrected' })
      .expect(200);
    expect((await events()).map((e) => e.event_type)).toEqual(['ArticlePublished', 'ArticleUpdated']);
  });

  it('writes no event when the publish fails', async () => {
    const article = await publishArticle(t, 'Only once');
    await request(t.http).post(`/articles/${article.id}/publish`).set('Authorization', `Bearer ${await editor()}`).expect(409);
    expect(await events()).toHaveLength(1);
  });

  it('relays events in order, keyed by article, and marks them sent', async () => {
    const a = await publishArticle(t, 'First');
    const b = await publishArticle(t, 'Second');
    const producer = fakeProducer();
    expect(await relay(producer).relayOnce()).toBe(2);
    expect(producer.sent.map((m) => m.key)).toEqual([a.id, b.id]);
    expect(producer.sent[0].headers['event-type']).toBe('ArticlePublished');
    expect(JSON.parse(producer.sent[0].value).article.title).toBe('First');
    expect((await events()).every((e) => e.sent_at !== null)).toBe(true);
    expect(await relay(producer).relayOnce()).toBe(0); // nothing left
  });

  it('keeps events unsent when Kafka is down, and sends them later', async () => {
    await publishArticle(t, 'Waits for Kafka');
    await expect(relay(fakeProducer({ failWith: new Error('broker down') })).relayOnce()).rejects.toThrow('broker down');
    expect((await events())[0].sent_at).toBeNull();

    const producer = fakeProducer();
    expect(await relay(producer).relayOnce()).toBe(1);
  });

  it('never sends a row twice when two relays run at once (SKIP LOCKED)', async () => {
    for (const n of [1, 2, 3, 4, 5]) await publishArticle(t, `Parallel ${n}`);
    const p1 = fakeProducer({ delayMs: 20 });
    const p2 = fakeProducer({ delayMs: 20 });
    const [n1, n2] = await Promise.all([relay(p1).relayOnce(), relay(p2).relayOnce()]);
    const keys = [...p1.sent, ...p2.sent].map((m) => m.key);
    expect(n1 + n2).toBe(5);
    expect(new Set(keys).size).toBe(5);
  });
});
