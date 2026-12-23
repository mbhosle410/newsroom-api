import { MigrationInterface, QueryRunner } from 'typeorm';

export class Outbox1734900000000 implements MigrationInterface {
  name = 'Outbox1734900000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE outbox_events (
        id             bigserial PRIMARY KEY,
        event_id       uuid NOT NULL,
        aggregate_id   uuid NOT NULL,
        event_type     varchar NOT NULL,
        schema_version integer NOT NULL,
        payload        jsonb NOT NULL,
        traceparent    varchar,
        created_at     timestamptz NOT NULL DEFAULT now(),
        sent_at        timestamptz,
        CONSTRAINT uq_outbox_event_id UNIQUE (event_id)
      )`);
    // The relay only ever looks for unsent rows in insert order. A partial index
    // keeps that lookup small however many sent rows pile up.
    await q.query(`CREATE INDEX ix_outbox_unsent ON outbox_events (id) WHERE sent_at IS NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE outbox_events`);
  }
}
