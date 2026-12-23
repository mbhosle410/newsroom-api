# Stage 1: install everything, compile TypeScript, then drop dev dependencies.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# Stage 2: only compiled JavaScript and production dependencies, run as a non-root user.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://localhost:3000/health || exit 1
# Apply migrations, load demo articles if DEMO_SEED=true, then start the API. The same image also runs the outbox relay:
#   node --require ./dist/observability/tracing.js dist/outbox/relay-main.js
CMD ["sh", "-c", "node dist/database/migrate.js && node dist/database/demo-seed.js && node --require ./dist/observability/tracing.js dist/main.js"]
