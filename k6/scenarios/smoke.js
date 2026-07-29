// Smoke test — 1 VU for ~30s. Sanity check that every endpoint we care about
// responds. Run this before any real load test.

import http from 'k6/http';
import { group, sleep } from 'k6';

import { urls, params, summaryTrendStats, baseThresholds } from '../lib/config.js';
import {
  randomProductId,
  randomUserId,
  randomSearchTerm,
  newUserPayload,
  newOrderPayload,
} from '../lib/data.js';
import { checkStatus, checkOk, checkPagedList } from '../lib/checks.js';
import { recordOrderResult, recordUserResult, recordReadResult } from '../lib/metrics.js';

export const options = {
  scenarios: {
    smoke: {
      executor: 'constant-vus',
      vus: 1,
      duration: '30s',
      gracefulStop: '10s',
    },
  },
  thresholds: {
    ...baseThresholds,
  },
  summaryTrendStats,
};

export default function () {
  group('browse', function () {
    const list = http.get(urls.products(0, 20), params({ tags: { name: 'GET /products' } }));
    checkOk(list, 'GET /products 2xx');
    checkPagedList(list);
    recordReadResult(list);

    const detail = http.get(
      urls.productById(randomProductId()),
      params({ tags: { name: 'GET /products/{id}' } }),
    );
    checkOk(detail, 'GET /products/{id} 2xx');
    recordReadResult(detail);
    sleep(1);
  });

  group('search', function () {
    const res = http.get(
      urls.productSearch(randomSearchTerm(), 0, 20),
      params({ tags: { name: 'GET /products/search' } }),
    );
    checkOk(res, 'GET /products/search 2xx');
    recordReadResult(res);
    sleep(1);
  });

  group('user', function () {
    const res = http.get(
      urls.userById(randomUserId()),
      params({ tags: { name: 'GET /users/{id}' } }),
    );
    checkOk(res, 'GET /users/{id} 2xx');
    recordReadResult(res);

    const created = http.post(
      urls.users(),
      JSON.stringify(newUserPayload()),
      params({ tags: { name: 'POST /users' } }),
    );
    checkStatus(created, 201, 'POST /users 201');
    recordUserResult(created);
    sleep(1);
  });

  group('order', function () {
    const created = http.post(
      urls.orders(),
      JSON.stringify(newOrderPayload()),
      params({ tags: { name: 'POST /orders' } }),
    );
    checkStatus(created, 201, 'POST /orders 201');
    const ok = recordOrderResult(created);

    if (ok) {
      const body = created.json();
      const orderId = body && (body.id || body.orderId);
      if (orderId) {
        const detail = http.get(
          urls.orderById(orderId),
          params({ tags: { name: 'GET /orders/{id}' } }),
        );
        checkOk(detail, 'GET /orders/{id} 2xx');
        recordReadResult(detail);
      }
    }
    sleep(1);
  });
}
