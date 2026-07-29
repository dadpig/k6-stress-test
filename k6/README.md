# k6 Load-Testing Suite

Load and stress tests for the Spring Boot demo API. Written in pure JavaScript
against the [k6](https://grafana.com/docs/k6/latest/) runtime — no npm, no
TypeScript, self-contained.

## Layout

```
k6/
  scenarios/
    smoke.js      1 VU, 30s          — sanity check before every real run
    ramp-up.js    0->200 VUs, 6 min  — PRIMARY DEMO
    stress.js     10 -> 500 rps      — find the knee of the curve
    spike.js      10 -> 300 rps      — sudden traffic surge
    soak.js       50 rps for 30m     — leak / drift detection
  lib/
    config.js     base URL, headers, url builders, baseline thresholds
    data.js       random product/user id, unique email, order payload
    checks.js     reusable status/body checks that feed the `checks` metric
    metrics.js    order_creation_duration / orders_created / business_errors
  run.sh          helper: `./run.sh <scenario>` via docker compose
```

## Running

### Via the docker-compose service

Preferred — the compose file provides the `k6` service, the target API on
`http://app:8080`, and a Prometheus running with remote-write enabled.

```bash
./run.sh smoke
./run.sh ramp-up
./run.sh stress
./run.sh spike
./run.sh soak
```

`run.sh` invokes:

```
docker compose run --rm k6 run --out experimental-prometheus-rw /scripts/scenarios/<name>.js
```

The compose file is expected to set:

```
K6_PROMETHEUS_RW_SERVER_URL=http://prometheus:9090/api/v1/write
K6_PROMETHEUS_RW_TREND_STATS='p(95),p(99),min,max,avg'
K6_BASE_URL=http://app:8080
```

Do NOT hardcode those in the scripts.

### Standalone (host binary)

If you have a local `k6` and just want to smoke test against a locally-running
app on `http://localhost:8080`:

```bash
K6_BASE_URL=http://localhost:8080 k6 run k6/scenarios/smoke.js
```

`run.sh` will automatically fall back to this mode if the compose `k6` service
isn't defined.

### Shortening the soak run in CI

`soak.js` reads `K6_DURATION` — override the default `30m`:

```bash
K6_DURATION=5m ./run.sh soak
```

## What to look for

| Scenario | Watch this |
|----------|-----------|
| `smoke`   | Any threshold breach = the app isn't ready to be tested. |
| `ramp-up` | `p(95)` staying under 500ms while VUs climb; `order_creation_duration` under 800ms; `business_errors` under 5%. |
| `stress`  | The rps at which `http_req_duration` starts hockey-sticking — that's your capacity ceiling. |
| `spike`   | Recovery: after the 300rps burst drops, latency should return to baseline within seconds. |
| `soak`    | Latency drift, memory-related 5xx, connection-pool exhaustion late in the run. |

## Metrics published

Standard k6 metrics (`http_req_duration`, `http_req_failed`, `checks`, `iterations`, `vus`) plus:

- `order_creation_duration` — Trend, ms, successful POST /api/orders only.
- `orders_created` — Counter, total 201s from POST /api/orders.
- `business_errors` — Rate, 4xx/5xx that aren't an expected 409 (dup email).

Per-endpoint aggregation is possible in Grafana via the `name` tag:
`GET /products`, `GET /products/{id}`, `GET /products/search`,
`GET /users/{id}`, `POST /users`, `POST /orders`, `GET /orders/{id}`.

## Rules the suite follows

- Open-model executors (`ramping-arrival-rate`, `constant-arrival-rate`) where
  raw throughput matters — closed-model `ramping-vus` only for the ramp-up
  demo where user count is the interesting variable.
- `POST /api/users` always sends a UNIQUE email combining `__VU`, `__ITER`
  and a random suffix — a `Date.now()` alone is not collision-proof.
- All emails are `@example.com`. No PII or real customer data anywhere.
- `sleep()` with jitter to simulate think time in ramp-up/smoke/soak;
  stress and spike run with no think time to drive raw rps.
