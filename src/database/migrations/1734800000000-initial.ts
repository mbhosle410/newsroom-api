import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Written by hand rather than generated, so every constraint and index is on
 * purpose and easy to read in review.
 */
export class Initial1734800000000 implements MigrationInterface {
  name = 'Initial1734800000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TYPE article_status AS ENUM ('draft', 'in_review', 'published')`);

    await q.query(`
      CREATE TABLE authors (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        keycloak_sub varchar NOT NULL,
        name         varchar NOT NULL,
        email        varchar,
        created_at   timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_authors_keycloak_sub UNIQUE (keycloak_sub)
      )`);

    await q.query(`
      CREATE TABLE tags (
        id   serial PRIMARY KEY,
        slug varchar NOT NULL,
        name varchar NOT NULL,
        CONSTRAINT uq_tags_slug UNIQUE (slug)
      )`);

    await q.query(`
      CREATE TABLE articles (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug         varchar NOT NULL,
        title        varchar NOT NULL,
        summary      text NOT NULL DEFAULT '',
        body         text NOT NULL,
        status       article_status NOT NULL DEFAULT 'draft',
        author_id    uuid NOT NULL REFERENCES authors (id) ON DELETE RESTRICT,
        published_at timestamptz,
        version      integer NOT NULL,
        created_at   timestamptz NOT NULL DEFAULT now(),
        updated_at   timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_articles_slug UNIQUE (slug),
        CONSTRAINT ck_published_has_date CHECK (status <> 'published' OR published_at IS NOT NULL)
      )`);
    await q.query(`CREATE INDEX ix_articles_author_id ON articles (author_id)`);
    await q.query(
      `CREATE INDEX ix_articles_published ON articles (published_at, id) WHERE status = 'published'`,
    );

    await q.query(`
      CREATE TABLE article_tags (
        article_id uuid    NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
        tag_id     integer NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
        PRIMARY KEY (article_id, tag_id)
      )`);
    // The primary key covers lookups by article; this one covers "articles with tag X".
    await q.query(`CREATE INDEX ix_article_tags_tag_id ON article_tags (tag_id)`);

    await q.query(`
      CREATE TABLE article_revisions (
        id              serial PRIMARY KEY,
        article_id      uuid NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
        revision_number integer NOT NULL,
        change          varchar(20) NOT NULL,
        title           varchar NOT NULL,
        summary         text NOT NULL,
        body            text NOT NULL,
        edited_by       uuid NOT NULL REFERENCES authors (id),
        created_at      timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_revision_number UNIQUE (article_id, revision_number)
      )`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE article_revisions`);
    await q.query(`DROP TABLE article_tags`);
    await q.query(`DROP TABLE articles`);
    await q.query(`DROP TABLE tags`);
    await q.query(`DROP TABLE authors`);
    await q.query(`DROP TYPE article_status`);
  }
}
