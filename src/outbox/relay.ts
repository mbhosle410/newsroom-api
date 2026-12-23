import { context, propagation, SpanKind, trace } from '@opentelemetry/api';
import { Producer } from 'kafkajs';
import { Counter, Gauge, Registry } from 'prom-client';
import { DataSource } from 'typeorm';
import { OutboxEvent } from './outbox-event.entity';

export interface RelayOptions {
  topic: string;
  batchSize?: number;
}

const tracer = trace.getTracer('outbox-relay');

/**
 * Moves events from the outbox table to Kafka.
 *
 * Each batch runs in one transaction:
 *   1. SELECT the oldest unsent rows FOR UPDATE SKIP LOCKED, so two relays
 *      never send the same rows and neither blocks the other
 *   2. send each row to Kafka, keyed by article ID so one article's events stay
 *      in order (same key -> same partition)
 *   3. mark them sent, then COMMIT
 *
 * If Kafka is down, the send throws, the transaction rolls back and the rows
 * are tried again next round. If the process dies after sending but before the
 * commit, the rows are sent again. So delivery is at least once, and consumers
 * must ignore duplicates (they do, by eventId).
 */
export class OutboxRelay {
  readonly sent: Counter;
  readonly pending: Gauge;

  constructor(
    private readonly dataSource: DataSource,
    private readonly producer: Pick<Producer, 'send'>,
    private readonly options: RelayOptions,
    registry: Registry,
  ) {
    this.sent = new Counter({ name: 'outbox_events_sent_total', help: 'Events sent to Kafka', registers: [registry] });
    this.pending = new Gauge({
      name: 'outbox_events_pending',
      help: 'Events written but not yet sent',
      registers: [registry],
      collect: async () => {
        const [{ count }] = await this.dataSource.query(
          'SELECT count(*)::int AS count FROM outbox_events WHERE sent_at IS NULL',
        );
        this.pending.set(count);
      },
    });
  }

  /** Sends one batch. Returns how many events were sent. */
  async relayOnce(): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager
        .createQueryBuilder(OutboxEvent, 'e')
        .where('e.sent_at IS NULL')
        .orderBy('e.id', 'ASC')
        .limit(this.options.batchSize ?? 100)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany();
      if (!rows.length) return 0;

      for (const row of rows) await this.send(row);

      await manager
        .createQueryBuilder()
        .update(OutboxEvent)
        .set({ sentAt: () => 'now()' })
        .whereInIds(rows.map((r) => r.id))
        .execute();
      this.sent.inc(rows.length);
      return rows.length;
    });
  }

  private async send(row: OutboxEvent): Promise<void> {
    // Continue the trace of the request that wrote the event.
    const parent = propagation.extract(context.active(), row.traceparent ? { traceparent: row.traceparent } : {});
    await context.with(parent, () =>
      tracer.startActiveSpan(`outbox send ${row.eventType}`, { kind: SpanKind.PRODUCER }, async (span) => {
        try {
          const headers: Record<string, string> = {
            'event-id': row.eventId,
            'event-type': row.eventType,
            'schema-version': String(row.schemaVersion),
          };
          propagation.inject(context.active(), headers); // traceparent for the consumers
          await this.producer.send({
            topic: this.options.topic,
            messages: [{ key: row.aggregateId, value: JSON.stringify(row.payload), headers }],
          });
        } finally {
          span.end();
        }
      }),
    );
  }
}
