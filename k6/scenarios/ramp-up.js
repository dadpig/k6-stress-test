// Ramp-up scenario — PRIMARY DEMO.
//
// Shape: 0 -> 50 VUs (1m) -> 200 VUs (2m) -> hold 200 VUs (2m) -> 0 (1m).
// Traffic mix (per iteration):
//   60% browse (list + 2-3 detail views)
//   20% search
//   15% place order
//    5% create user
// Custom thresholds gate order latency and business error rate.

import http from 'k6/http';
import { group, sleep } from 'k6';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

import { urls, params, summaryTrendStats, baseThresholds } from '../lib/config.js';
import {
  randomProductId,
  randomSearchTerm,
  newUserPayload,
  newOrderPayload,
} from '../lib/data.js';
import { checkStatus, checkOk, checkPagedList } from '../lib/checks.js';
import { recordOrderResult, recordUserResult, recordReadResult } from '../lib/metrics.js';

export const options = {
  scenarios: {
    ramp_up: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 50 },
        { duration: '2m', target: 200 },
        { duration: '2m', target: 200 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    ...baseThresholds,
    order_creation_duration: ['p(95)<800'],
    business_errors: ['rate<0.05'],
    orders_created: ['count>0'],
  },
  summaryTrendStats,
};

// Jittered think time — 0.5s to 2.5s.
function think() {
  sleep(0.5 + Math.random() * 2);
}

function browse() {
  group('browse', function () {
    const list = http.get(
      urls.products(randomIntBetween(0, 9), 20),
      params({ tags: { name: 'GET /products' } }),
    );
    checkOk(list, 'GET /products 2xx');
    checkPagedList(list);
    recordReadResult(list);
    think();

    const viewCount = randomIntBetween(2, 3);
    for (let i = 0; i < viewCount; i++) {
      const detail = http.get(
        urls.productById(randomProductId()),
        params({ tags: { name: 'GET /products/{id}' } }),
      );
      checkOk(detail, 'GET /products/{id} 2xx');
      recordReadResult(detail);
      think();
    }
  });
}

function search() {
  group('search', function () {
    const res = http.get(
      urls.productSearch(randomSearchTerm(), 0, 20),
      params({ tags: { name: 'GET /products/search' } }),
    );
    checkOk(res, 'GET /products/search 2xx');
    checkPagedList(res);
    recordReadResult(res);
    think();
  });
}

function order() {
  group('order', function () {
    // Look at a product first, then order — a realistic session.
    const detail = http.get(
      urls.productById(randomProductId()),
      params({ tags: { name: 'GET /products/{id}' } }),
    );
    checkOk(detail, 'GET /products/{id} 2xx');
    recordReadResult(detail);
    think();

    const created = http.post(
      urls.orders(),
      JSON.stringify(newOrderPayload()),
      params({ tags: { name: 'POST /orders' } }),
    );
    checkStatus(created, 201, 'POST /orders 201');
    recordOrderResult(created);
    think();
  });
}

function createUser() {
  group('signup', function () {
    const res = http.post(
      urls.users(),
      JSON.stringify(newUserPayload()),
      params({ tags: { name: 'POST /users' } }),
    );
    checkStatus(res, 201, 'POST /users 201');
    recordUserResult(res);
    think();
  });
}

export default function () {
  const roll = Math.random();
  if (roll < 0.60) {
    browse();
  } else if (roll < 0.80) {
    search();
  } else if (roll < 0.95) {
    order();
  } else {
    createUser();
  }
}
