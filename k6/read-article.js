/**
 * Load test for GET /articles/slug/:slug, the hottest read path.
 *
 *   k6 run k6/read-article.js                       (k6 installed)
 *   docker run --rm -i --network host grafana/k6 run - < k6/read-article.js
 *
 * Run it once with the cache on and once with CACHE_ENABLED=false, then
 * compare http_req_duration p(95).
 */
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  scenarios: {
    readers: { executor: 'constant-vus', vus: 20, duration: '30s' },
  },
  thresholds: { http_req_failed: ['rate<0.01'] },
};

// Runs once: collect slugs to read, the most recent 100 articles.
export function setup() {
  const slugs = [];
  let cursor = '';
  while (slugs.length < 100) {
    const res = http.get(`${BASE}/articles?limit=50${cursor ? `&cursor=${cursor}` : ''}`);
    const page = res.json();
    slugs.push(...page.items.map((a) => a.slug));
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  if (!slugs.length) throw new Error('No published articles. Run `npm run seed` first.');
  return { slugs };
}

export default function (data) {
  const slug = data.slugs[Math.floor(Math.random() * data.slugs.length)];
  const res = http.get(`${BASE}/articles/slug/${slug}`);
  check(res, { 'status is 200': (r) => r.status === 200 });
}
