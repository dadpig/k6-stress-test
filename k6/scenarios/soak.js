// Soak test — constant 50 rps for 30 minutes.
// Looks for slow leaks, GC pauses, connection-pool exhaustion, cache drift.
//
// CI hint: shorten via env, e.g. `K6_DURATION=5m k6 run soak.js`.
// (The compose file or run.sh can pass this through.)

import http from 'k6/http';
import { group } from 'k6';

import { urls, params, summaryTrendStats, baseThresholds } from '../lib/config.js';
import {
  randomProductId,
  randomSearchTerm,
  newOrderPayload,
} from '../lib/data.js';
import { checkOk, checkStatus } from '../lib/checks.js';
import { recordOrderResult, recordReadResult } from '../lib/metrics.js';

const DURATION = __ENV.K6_DURATION || '30m';

export const options = {
  scenarios: {
    soak: {
      executor: 'constant-arrival-rate',
      rate: 50,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 20,
      maxVUs: 100,
      gracefulStop: '30s',
    },
  },
  thresholds: {
    ...baseThresholds,
    business_errors: ['rate<0.02'],
    // Soak-specific: even at p99 latency must stay well below 1s across 30m.
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
  },
  summaryTrendStats,
};

export default function () {
  const roll = Math.random();

  if (roll < 0.70) {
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
  } else if (roll < 0.90) {
    group('search', function () {
      const res = http.get(
        urls.productSearch(randomSearchTerm(), 0, 20),
        params({ tags: { name: 'GET /products/search' } }),
      );
      checkOk(res, 'GET /products/search 2xx');
      recordReadResult(res);
    });
  } else {
    group('order', function () {
      const created = http.post(
        urls.orders(),
        JSON.stringify(newOrderPayload()),
        params({ tags: { name: 'POST /orders' } }),
      );
      checkStatus(created, 201, 'POST /orders 201');
      recordOrderResult(created);
    });
  }
}
