// Stress test — ramping-arrival-rate 10 -> 500 rps over 5 minutes.
// Uses open-model executor so target rps is decoupled from response latency.
// No think-time here: we want raw throughput to find the knee of the curve.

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

export const options = {
  scenarios: {
    stress: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 50,
      maxVUs: 500,
      stages: [
        { duration: '1m', target: 100 },
        { duration: '2m', target: 300 },
        { duration: '2m', target: 500 },
        { duration: '30s', target: 0 },
      ],
      gracefulStop: '30s',
    },
  },
  thresholds: {
    // Under stress we still expect low error rate — but latency budgets are
    // held to the same baseline so regressions surface immediately.
    ...baseThresholds,
    business_errors: ['rate<0.05'],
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
