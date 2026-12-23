/**
 * The relay process: `node dist/outbox/relay-main.js`.
 * Runs next to the API (its own Deployment in Kubernetes), polling the outbox.
 */
import '../config/load-env';
import 'reflect-metadata';
import { createServer } from 'node:http';
import { Kafka, logLevel } from 'kafkajs';
import { collectDefaultMetrics, Registry } from 'prom-client';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../database/options';
import { OutboxRelay } from './relay';

const POLL_MS = Number(process.env.RELAY_POLL_MS ?? 500);
const log = (msg: string, extra: object = {}) =>
  console.log(JSON.stringify({ level: 'info', service: 'outbox-relay', msg, ...extra, time: new Date().toISOString() }));

async function main() {
  const dataSource = await new DataSource(dataSourceOptions(process.env.DATABASE_URL ?? '')).initialize();
  const kafka = new Kafka({
    clientId: 'outbox-relay',
    brokers: (process.env.KAFKA_BROKERS ?? 'localhost:9094').split(','),
    logLevel: logLevel.WARN,
  });
  // Idempotent producer: Kafka drops duplicates caused by the producer's own retries.
  const producer = kafka.producer({ idempotent: true, maxInFlightRequests: 1 });
  await producer.connect();

  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const relay = new OutboxRelay(dataSource, producer, { topic: process.env.KAFKA_TOPIC ?? 'newsroom.articles.v1' }, registry);

  let healthy = true;
  const server = createServer(async (req, res) => {
    if (req.url === '/metrics') {
      res.setHeader('content-type', registry.contentType);
      return res.end(await registry.metrics());
    }
    res.statusCode = healthy ? 200 : 503;
    res.end(JSON.stringify({ status: healthy ? 'ok' : 'failing' }));
  });
  server.listen(Number(process.env.RELAY_PORT ?? 3100));

  let running = true;
  const stop = async () => {
    running = false;
    log('shutting down');
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  log('relay started', { pollMs: POLL_MS });
  while (running) {
    try {
      const sent = await relay.relayOnce();
      healthy = true;
      if (sent) log('sent events', { count: sent });
      // A full batch means there may be more waiting; go again straight away.
      if (sent < 100) await new Promise((r) => setTimeout(r, POLL_MS));
    } catch (error) {
      healthy = false;
      console.error(JSON.stringify({ level: 'error', service: 'outbox-relay', msg: 'relay failed', error: String(error) }));
      await new Promise((r) => setTimeout(r, POLL_MS * 4));
    }
  }
  await producer.disconnect();
  await dataSource.destroy();
  server.close();
}

void main();
