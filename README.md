# Newsroom API

**Live demo:** [newsroom-api-86ek.onrender.com/docs](https://newsroom-api-86ek.onrender.com/docs).
It's read-only: browse eight sample articles over REST or GraphQL. Writing and
publishing need Keycloak, which isn't hosted, so those endpoints answer `401`. It's
on a free plan, so the first visit after 15 idle minutes takes about a minute to wake
it. [How it's deployed](#deploy-a-free-live-demo).

A headless CMS API for a news site. Writers draft articles, editors review and
publish them, and the front end reads published articles over REST or GraphQL.

What it shows:

- **Node.js with SQL and an ORM:** NestJS 11, TypeScript, PostgreSQL with TypeORM and
  hand-written migrations: foreign keys, unique and check constraints, a partial index.
- **A transactional publish workflow:** draft, in review, published. Every step
  updates the article and writes a revision in one transaction, with a row lock.
- **No lost updates:** each article has a version; an edit based on an old version
  gets `409 Conflict` instead of overwriting someone else's change.
- **Single sign-on with Keycloak:** OpenID Connect (the same protocol Okta uses),
  authorization code flow with PKCE, JWT checks in a NestJS guard, writer and editor
  roles.
- **A GraphQL read layer** with DataLoader, so 20 articles with their authors and tags
  take 3 queries instead of 41, plus a query depth limit.
- **Caching at two levels:** Redis cache-aside for published articles, cleared on
  publish, and `Cache-Control` and `ETag` headers for the CDN in front.
- **Rate limiting, validation and OpenAPI docs** at `/docs`.
- **A transactional outbox and a Kafka relay:** publishing writes an event in the same
  transaction, and `src/outbox/relay-main.ts` sends it to Kafka. The consumers are in
  the [newsroom-events](../newsroom-events) repo.
- **Metrics and tracing:** Prometheus metrics at `/metrics` and OpenTelemetry traces
  (on when `OTEL_EXPORTER_OTLP_ENDPOINT` is set).
- **Tests against real PostgreSQL and Redis** (Testcontainers locally, service
  containers in GitHub Actions), and a k6 load test.

## Architecture

```
  Browser / front end                                   Keycloak (OIDC)
        │   1. sign in (code + PKCE) ─────────────────────▶  issues signed JWTs
        │   2. Bearer token                                   │ public keys (JWKS)
        ▼                                                     ▼
  ┌─────────────────────────── NestJS ────────────────────────────────┐
  │ REST /articles ── JwtAuthGuard ── RolesGuard ── ArticlesService ──┼──▶ PostgreSQL
  │ GraphQL /graphql ── resolvers ── DataLoader (batches) ────────────┼──▶ (TypeORM)
  │ GET /articles/slug/:slug ── ArticleCacheService ──────────────────┼──▶ Redis
  └───────────────────────────────────────────────────────────────────┘
        ▲ Cache-Control, ETag
     CDN (CloudFront, Fastly)
```

## Run it

You need Docker.

```bash
docker compose up --build
```

This starts PostgreSQL, Redis, Keycloak (with the `newsroom` realm imported) and the
API on port 3000. The API applies its migrations on start.

- OpenAPI docs: http://localhost:3000/docs
- GraphQL (Apollo Sandbox in the browser): http://localhost:3000/graphql
- Keycloak admin: http://localhost:8080 (admin / admin)

### Sign in and publish an article

The realm has two demo users: `asha` / `asha-demo-pass` (writer) and
`ravi` / `ravi-demo-pass` (editor). These passwords are for local use only.
The same realm also holds the Paywall's clients and a `newsroom-service` service
account, so one sign-in works across the platform (see the paywall repo).

```bash
npm install
npm run token          # opens Keycloak in your browser; sign in as asha
export WRITER=<printed token>
npm run token          # sign in as ravi (use a private window, or sign out first)
export EDITOR=<printed token>

# Writer creates a draft and submits it
curl -s -X POST localhost:3000/articles -H "Authorization: Bearer $WRITER" \
  -H 'content-type: application/json' \
  -d '{"title": "Monsoon reaches Mumbai", "body": "The rains arrived...", "tags": ["Weather"]}'
curl -s -X POST localhost:3000/articles/<id>/submit -H "Authorization: Bearer $WRITER"

# Editor publishes it
curl -s -X POST localhost:3000/articles/<id>/publish -H "Authorization: Bearer $EDITOR"

# Anyone can read it
curl -si localhost:3000/articles/slug/monsoon-reaches-mumbai     # X-Cache: MISS, then HIT
curl -s localhost:3000/graphql -H 'content-type: application/json' \
  -d '{"query": "{ articles(first: 5) { items { title author { name } tags { name } } nextCursor } }"}'
```

Tokens last 5 minutes; run `npm run token` again for a new one.

### Endpoints

| Method and path | Who | What |
| --- | --- | --- |
| `GET /articles?limit&cursor&tag` | anyone | published articles, newest first, cursor pagination |
| `GET /articles/slug/:slug` | anyone | one published article; Redis cache, ETag, Cache-Control |
| `POST /graphql` | anyone | `article(slug)`, `articles(tag, first, after)`, `tags` |
| `GET /tags` | anyone | all tags |
| `POST /articles` | writer, editor | create a draft |
| `GET /articles/:id` | its author, editor | one article in any status |
| `PATCH /articles/:id` | its author (drafts only), editor | edit; send the `version` you read |
| `POST /articles/:id/submit` | its author, editor | draft to in review |
| `POST /articles/:id/publish` | editor | in review to published |
| `POST /articles/:id/return` | editor | in review back to draft |
| `GET /articles/:id/revisions` | its author, editor | every saved step |
| `GET /health` | anyone | readiness: Postgres and Redis status |
| `GET /health/live` | anyone | liveness: the process is up (no dependency checks) |
| `GET /metrics` | Prometheus | request counts and latency by route |

### Run without Docker for the API

```bash
docker compose up -d db redis keycloak
cp .env.example .env
npm install
npm run migrate:dev
npm run start:dev
```

### Tests

```bash
npm test               # unit tests: workflow rules, slugs, cursors, depth limit
npm run test:e2e       # starts throwaway Postgres and Redis containers (Testcontainers)

# or against databases you already run (the name must contain "test"; it is wiped):
TEST_DATABASE_URL=postgres://newsroom:newsroom@localhost:5432/newsroom_test \
TEST_REDIS_URL=redis://localhost:6379 npm run test:e2e
```

54 tests: 17 unit and 37 end to end. The end-to-end tests use the real AppModule. The
only thing replaced is where the signing keys come from: a test key pair stands in for
Keycloak's, so tests can sign tokens with any roles, issuer, audience or expiry. They
cover forged, expired and wrong-audience tokens, roles, the whole workflow, a stale
version, two edits racing on the same version, pagination, tag filters, cache hits and
clearing, a 304, Redis being down, the N+1 query count, rate limiting, metrics, and
the outbox: events written only when a publish commits, relayed in order, kept when
Kafka is down, and never sent twice by two relays running at once.

## Deploy a free live demo

A read-only demo runs at no cost on three free plans: Render for the API, Neon for
PostgreSQL and Upstash for Redis. Keycloak isn't hosted, so a visitor can read
articles over REST and GraphQL and browse `/docs`, while the write endpoints answer
`401`. Signing in and publishing are shown in the local setup above.

1. In Neon, create a project in AWS Singapore (`ap-southeast-1`) and copy its
   connection string (`postgresql://...neon.tech/neondb?sslmode=require`).
2. In Upstash, create a Redis database in Singapore and copy its `rediss://` URL
   (the TLS one).
3. In Render, choose **New > Blueprint**, pick this repository and paste the two
   URLs as `DATABASE_URL` and `REDIS_URL`. `render.yaml` sets up the rest.

On start the image applies the migrations, then `DEMO_SEED=true` loads eight sample
articles into an empty database (`src/database/demo-seed.ts`; it skips a database
that already has published articles). The free service sleeps after 15 minutes
without traffic, and the next visit takes about a minute to wake it.

## Schema

```
authors            id uuid, keycloak_sub (unique), name, email, created_at
tags               id, slug (unique), name
articles           id uuid, slug (unique), title, summary, body,
                   status article_status (draft | in_review | published),
                   author_id → authors, published_at, version, created_at, updated_at
                   check: published articles have a published_at
                   index: (published_at, id) WHERE status = 'published'
article_tags       article_id → articles (cascade), tag_id → tags, primary key (both)
article_revisions  id, article_id → articles (cascade), revision_number, change,
                   title, summary, body, edited_by → authors, created_at
                   unique (article_id, revision_number)
outbox_events      id bigserial, event_id (unique), aggregate_id, event_type, schema_version,
                   payload jsonb, traceparent, created_at, sent_at
                   index: (id) WHERE sent_at IS NULL
```

The migrations are in `src/database/migrations/`.

## Load test

`k6/read-article.js` reads random articles by slug with 20 virtual users for 30
seconds. With 500 seeded articles (`npm run seed -- 500`):

| | p95 latency | Requests per second |
| --- | --- | --- |
| Redis cache off (`CACHE_ENABLED=false`) | 38.9 ms | 754 |
| Redis cache on | 25.1 ms | 1,404 |

Measured with `docker compose` and k6 on the same 4-CPU Linux VM, so treat these as
relative, and re-run them on your own machine before quoting them:

```bash
THROTTLE_LIMIT=1000000 CACHE_ENABLED=false docker compose up -d api
docker run --rm -i --network host grafana/k6 run - < k6/read-article.js
THROTTLE_LIMIT=1000000 CACHE_ENABLED=true docker compose up -d api
docker run --rm -i --network host grafana/k6 run - < k6/read-article.js
```

(The rate limit is raised for the test, or k6 would get 429s.)

## Design choices

- **Hand-written migrations, `synchronize: false`.** The schema only changes through
  reviewed migrations, never by TypeORM guessing from the entities.
- **Optimistic locking for edits, a row lock inside each transaction.** An editor can
  keep an article open for minutes, so holding a database lock that long is wrong.
  Instead the client sends the version it read. Inside the short transaction,
  `SELECT ... FOR UPDATE` makes concurrent saves queue, so the version check and
  the revision number can't race.
- **Clear the cache after commit, not before.** Clearing inside the transaction leaves
  a gap where a reader re-caches the old row before the commit is visible.
- **Cache failures don't fail requests.** Redis errors are logged and treated as a miss;
  the client is set to fail fast instead of queueing commands.
- **The version is the ETag.** It changes on every edit, so there is nothing to hash.
- **Slugs are guarded by the unique constraint, not a check-then-insert.** A clash
  retries with `-2`, `-3` in a new transaction, because a failed statement aborts a
  Postgres transaction.
- **Cursor pagination on `(published_at, id)`**, with a partial index that holds only
  published rows.
- **The API only verifies tokens.** It never sees passwords. It checks the signature
  against Keycloak's published keys (cached, refetched when a new key ID appears, which
  is how key rotation works), the issuer, the audience and the expiry.
- **Issuer and key URL are separate settings.** Inside Docker the API reaches Keycloak
  at `keycloak:8080`, but tokens are issued for `localhost:8080`.
- **GraphQL types are separate from entities**, so the public schema shows only
  published fields.

## What I'd change for production

- Store rate-limit counters in Redis so limits hold across several API instances, and
  limit writes per user, not only per IP.
- Cache the GraphQL `article(slug)` query too (it reads Postgres directly today), or put
  a persisted-query cache in front.
- Run migrations as a separate deploy step instead of on container start.
- Structured JSON logs with request IDs in the API itself (the consumers already have them).
- Image uploads with S3 pre-signed URLs.

## Project layout

```
src/
  articles/     entities, workflow rules, service (transactions), REST controller, DTOs
  auth/         JWT guard, roles guard, JWKS provider
  authors/      author upsert on first sign-in
  cache/        Redis client and cache-aside service
  common/       cursor and slug helpers, throttler guard
  config/       environment variables
  database/     TypeORM options, migrations, migrate script
  graphql/      GraphQL models, resolver, DataLoader factory
  health/       readiness and liveness checks
  observability/ Prometheus metrics, OpenTelemetry tracing
  outbox/       outbox table, event contract, relay to Kafka
test/           end-to-end tests and helpers
keycloak/       realm import: roles, clients, demo users
k6/             load test
scripts/        PKCE sign-in script, seed script
```

## What I learned

<!-- Two lines per working day: what you built, what surprised you. -->
