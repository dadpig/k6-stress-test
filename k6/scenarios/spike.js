// Spike test — cold at 10rps, hard spike to 300rps in 10s, hold 1min,
// drop back to 10rps for 30s. Exercises the app's ability to absorb a
// sudden traffic surge (auto-scaler wake, connection pool saturation).

import http from 'k6/http';
import { group } from 'k6';

import { urls, params, summaryTrendStats, baseThresholds } from '../lib/config.js';
import { randomProductId, randomSearchTerm } from '../lib/data.js';
import { checkOk } from '../lib/checks.js';
import { recordReadResult } from '../lib/metrics.js';

export const options = {
  scenarios: {
    spike: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 50,
      maxVUs: 500,
      stages: [
        { duration: '30s', target: 10 },   // baseline
        { duration: '10s', target: 300 },  // spike up
        { duration: '1m', target: 300 },   // hold at peak
        { duration: '30s', target: 10 },   // recover
      ],
      gracefulStop: '30s',
    },
  },
  thresholds: {
    // Under a spike, latency will breach — we still record the baseline
    // thresholds so the report highlights the impact, but relax failure rate
    // slightly since some 5xx during autoscale is acceptable.
    ...baseThresholds,
    http_req_failed: ['rate<0.05'],
    business_errors: ['rate<0.10'],
  },
  summaryTrendStats,
};

export default function () {
  const roll = Math.random();

  if (roll < 0.80) {
    group('browse', function () {
      const list = http.get(
        urls.products(0, 20),
        params({ tags: { name: 'GET /products' } }),
      );
      checkOk(list, 'GET /products 2xx');
      recordReadResult(list);

      const detail = http.get(
        urls.productById(randomProductId()),
        params({ tags: { name: 'GET /products/{id}' } }),
      );
      checkOk(detail, 'GET /products/{id} 2xx');
      recordReadResult(detail);
    });
  } else {
    group('search', function () {
      const res = http.get(
        urls.productSearch(randomSearchTerm(), 0, 20),
        params({ tags: { name: 'GET /products/search' } }),
      );
      checkOk(res, 'GET /products/search 2xx');
      recordReadResult(res);
    });
  }
}
