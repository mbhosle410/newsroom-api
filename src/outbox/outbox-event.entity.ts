import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Transactional outbox. An event row is written in the same transaction as the
 * change it describes, so the two can never disagree: if the publish commits,
 * the event exists; if it rolls back, so does the event. A separate relay
 * process reads unsent rows and sends them to Kafka.
 */
@Entity('outbox_events')
export class OutboxEvent {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string; // bigint comes back as a string from pg

  @Column({ name: 'event_id', type: 'uuid' })
  eventId: string;

  @Column({ name: 'aggregate_id', type: 'uuid' })
  aggregateId: string; // the article ID, used as the Kafka message key

  @Column({ name: 'event_type' })
  eventType: string;

  @Column({ name: 'schema_version' })
  schemaVersion: number;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  /** W3C trace context of the request that caused the event, so traces continue through Kafka. */
  @Column({ type: 'varchar', nullable: true })
  traceparent: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt: Date | null;
}
