// Custom business metrics surfaced to Prometheus (and the k6 summary).
//
// - order_creation_duration : Trend, recorded only when POST /api/orders succeeds
// - orders_created          : Counter, incremented per successful order
// - business_errors         : Rate, 1 when a request returns 4xx/5xx that is
//                              NOT an expected 409 (dup email conflict)

import { Counter, Rate, Trend } from 'k6/metrics';

export const orderCreationDuration = new Trend('order_creation_duration', true);
export const ordersCreated = new Counter('orders_created');
export const businessErrors = new Rate('business_errors');

// Record an order-creation attempt: bumps duration/counter on success and the
// business-error rate on unexpected failures.
export function recordOrderResult(res) {
  if (res.status === 201) {
    orderCreationDuration.add(res.timings.duration);
    ordersCreated.add(1);
    businessErrors.add(0);
    return true;
  }
  businessErrors.add(res.status >= 400);
  return false;
}

// Record a user-creation attempt: 409 (duplicate email) is expected under load
// and NOT counted as a business error.
export function recordUserResult(res) {
  if (res.status === 201) {
    businessErrors.add(0);
    return true;
  }
  if (res.status === 409) {
    // Expected duplicate-email conflict; do not pollute business_errors.
    businessErrors.add(0);
    return false;
  }
  businessErrors.add(res.status >= 400);
  return false;
}

// Record a generic read result (products/users/orders GET).
export function recordReadResult(res) {
  businessErrors.add(res.status >= 400);
}
