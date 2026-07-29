// Test data generators. Deterministic where possible but seeded with __VU/__ITER
// plus randomString to guarantee uniqueness across VUs sharing the same ms.

import { randomIntBetween, randomString } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

// Product IDs are seeded 1..1000
export const PRODUCT_ID_MIN = 1;
export const PRODUCT_ID_MAX = 1000;

// User IDs are seeded 1..100
export const USER_ID_MIN = 1;
export const USER_ID_MAX = 100;

export function randomProductId() {
  return randomIntBetween(PRODUCT_ID_MIN, PRODUCT_ID_MAX);
}

export function randomUserId() {
  return randomIntBetween(USER_ID_MIN, USER_ID_MAX);
}

// A small pool of search terms — realistic-looking, always matches seeded data.
const SEARCH_TERMS = [
  'Product 1',
  'Product 42',
  'Product 100',
  'Product 250',
  'Product 999',
];

export function randomSearchTerm() {
  return SEARCH_TERMS[randomIntBetween(0, SEARCH_TERMS.length - 1)];
}

// Unique email — combines VU, ITER and a random suffix so two VUs firing on the
// same millisecond cannot collide (Date.now() alone is not enough).
export function uniqueEmail(vu, iter) {
  const v = vu !== undefined ? vu : __VU;
  const i = iter !== undefined ? iter : __ITER;
  return `user_${v}_${i}_${randomString(6).toLowerCase()}@example.com`;
}

export function newUserPayload() {
  const suffix = randomString(4).toLowerCase();
  return {
    name: `LoadTest User ${__VU}-${__ITER}-${suffix}`,
    email: uniqueEmail(),
  };
}

// Order with 1..3 line items, quantities 1..3, user 1..100.
export function newOrderPayload() {
  const itemCount = randomIntBetween(1, 3);
  const items = [];
  const seen = new Set();
  while (items.length < itemCount) {
    const productId = randomProductId();
    if (seen.has(productId)) continue;
    seen.add(productId);
    items.push({ productId, quantity: randomIntBetween(1, 3) });
  }
  return {
    userId: randomUserId(),
    items,
  };
}
