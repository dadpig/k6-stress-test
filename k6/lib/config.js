// Shared configuration for k6 scenarios.
// BASE_URL is resolved from the K6_BASE_URL env var so the same scripts run
// both inside docker-compose (service name `app`) and from the host.

const BASE_URL = __ENV.K6_BASE_URL || 'http://app:8080';

export const config = {
  baseUrl: BASE_URL,
  // Applied per-request via params.timeout
  timeoutMs: 10000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
};

// Convenience factory for k6 http params: merges timeout, headers and tags.
export function params(extra = {}) {
  const { tags = {}, headers = {}, ...rest } = extra;
  return {
    timeout: `${config.timeoutMs}ms`,
    headers: { ...config.headers, ...headers },
    tags,
    ...rest,
  };
}

// Endpoint URL builders — keep URL construction in one place.
export const urls = {
  products: (page = 0, size = 20) => `${BASE_URL}/api/products?page=${page}&size=${size}`,
  productById: (id) => `${BASE_URL}/api/products/${id}`,
  productSearch: (q, page = 0, size = 20) =>
    `${BASE_URL}/api/products/search?q=${encodeURIComponent(q)}&page=${page}&size=${size}`,
  userById: (id) => `${BASE_URL}/api/users/${id}`,
  users: () => `${BASE_URL}/api/users`,
  orders: () => `${BASE_URL}/api/orders`,
  orderById: (id) => `${BASE_URL}/api/orders/${id}`,
};

// Standard summary trend stats every scenario should share.
export const summaryTrendStats = ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'];

// Baseline thresholds every scenario extends.
export const baseThresholds = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: ['p(95)<500', 'p(99)<1000'],
  checks: ['rate>0.99'],
};
