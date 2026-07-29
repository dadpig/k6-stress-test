# Load-test run report

Fill in one of these per run. Replace every `{{TBD}}` with the actual value or
`n/a`. Attach the k6 summary JSON and a Grafana time-range link so the run is
reproducible.

---

## Run metadata

| Field | Value |
| --- | --- |
| Date / time (UTC) | `{{YYYY-MM-DDTHH:MM:SSZ}}` |
| Scenario | `{{smoke | ramp-up | stress | spike | soak}}` (`k6/scenarios/{{file}}.js`) |
| k6 version | `{{e.g. v0.54.0}}` |
| App git SHA | `{{short-sha}}` |
| App image tag | `{{TBD}}` |
| Host / runner | `{{OS, CPU cores, RAM, container limits}}` |
| Duration (planned / actual) | `{{Xm}} / {{Xm}}` |
| Command | `docker compose run --rm k6 run /scripts/scenarios/{{file}}.js` |

---

## Test configuration

- **Executor:** `{{ramping-vus | ramping-arrival-rate | constant-arrival-rate | constant-vus}}`
- **Load profile:** `{{stages or rate — copy from options block}}`
- **`preAllocatedVUs` / `maxVUs`:** `{{n}} / {{n}}`
- **Base URL:** `{{http://app:8080}}`
- **Thresholds set (from options.thresholds):**
  - `http_req_failed`: `{{rate<0.01}}`
  - `http_req_duration`: `{{p(95)<500, p(99)<1000}}`
  - `checks`: `{{rate>0.99}}`
  - `business_errors`: `{{rate<0.05}}`
  - `order_creation_duration`: `{{p(95)<800}}` (if applicable)
  - `orders_created`: `{{count>0}}` (if applicable)
- **Env overrides:** `K6_DURATION={{TBD}}`, `K6_BASE_URL={{TBD}}`, other `{{TBD}}`

---

## Executive summary

- **Verdict:** `{{PASS | FAIL}}`
- **Headline numbers:** `{{RPS achieved / p95 / error rate}}`
- **Biggest finding:** `{{one sentence — bottleneck, regression, or clean run}}`

---

## Results table

| Metric | Target | Actual | Verdict |
| --- | --- | --- | --- |
| Requests/sec (`k6_http_reqs_total` rate) | `{{TBD}}` | `{{TBD}}` | `{{PASS/FAIL}}` |
| p95 latency (`http_req_duration`) | `< 500 ms` | `{{TBD}} ms` | `{{PASS/FAIL}}` |
| p99 latency (`http_req_duration`) | `< 1000 ms` | `{{TBD}} ms` | `{{PASS/FAIL}}` |
| Error rate (`http_req_failed`) | `< 1 %` | `{{TBD}} %` | `{{PASS/FAIL}}` |
| Checks pass rate (`checks`) | `> 99 %` | `{{TBD}} %` | `{{PASS/FAIL}}` |
| Orders created (`orders_created`) | `> 0` | `{{TBD}}` | `{{PASS/FAIL}}` |
| Business errors (`business_errors`) | `{{rate<0.05}}` | `{{TBD}}` | `{{PASS/FAIL}}` |
| `dropped_iterations` | `= 0` | `{{TBD}}` | `{{PASS/FAIL}}` |

---

## Latency percentiles per endpoint

Tags used by `params({ tags: { name: ... } })` in the scripts: `GET /products`,
`GET /products/{id}`, `GET /products/search`, `GET /users/{id}`, `POST /users`,
`POST /orders`, `GET /orders/{id}`.

| Endpoint | p50 | p90 | p95 | p99 | RPS | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /products` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` |
| `GET /products/{id}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` |
| `GET /products/search` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` |
| `POST /orders` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` |
| `POST /users` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` | `{{TBD}}` |

---

## Thresholds breakdown

Every threshold from the scenario's `options.thresholds` block, with the actual
value observed at the end of the run.

| Threshold | Rule | Actual | Result |
| --- | --- | --- | --- |
| `http_req_failed` | `rate<0.01` | `{{TBD}}` | `{{PASS/FAIL}}` |
| `http_req_duration` | `p(95)<500` | `{{TBD}} ms` | `{{PASS/FAIL}}` |
| `http_req_duration` | `p(99)<1000` | `{{TBD}} ms` | `{{PASS/FAIL}}` |
| `checks` | `rate>0.99` | `{{TBD}}` | `{{PASS/FAIL}}` |
| `business_errors` | `{{rate<0.05}}` | `{{TBD}}` | `{{PASS/FAIL}}` |
| `order_creation_duration` | `p(95)<800` | `{{TBD}} ms` | `{{PASS/FAIL}}` |
| `orders_created` | `count>0` | `{{TBD}}` | `{{PASS/FAIL}}` |

---

## Server-side observations

From the `Spring Boot App` dashboard (`observability/grafana/dashboards/spring-app.json`).

| Signal | Metric | Peak / trend | Notes |
| --- | --- | --- | --- |
| Heap used | `jvm_memory_used_bytes{area="heap",application="loaddemo"}` | `{{peak MB, saw-tooth y/n}}` | `{{TBD}}` |
| GC pause fraction | `rate(jvm_gc_pause_seconds_sum{application="loaddemo"}[1m])` | `{{peak fraction}}` | `{{TBD}}` |
| Max GC pause | `jvm_gc_pause_seconds_max{application="loaddemo"}` | `{{ms}}` | `{{TBD}}` |
| Hikari active connections | `hikaricp_connections_active{application="loaddemo"}` | `{{peak / pool max}}` | `{{TBD}}` |
| Hikari pending | `hikaricp_connections_pending{application="loaddemo"}` | `{{peak}}` | `{{TBD}}` |
| Threads live | `jvm_threads_live_threads{application="loaddemo"}` | `{{peak}}` | `{{TBD}}` |
| Process CPU | `process_cpu_usage{application="loaddemo"}` | `{{peak fraction}}` | `{{TBD}}` |
| System CPU | `system_cpu_usage{application="loaddemo"}` | `{{peak fraction}}` | `{{TBD}}` |
| Server-side p95 by URI | `histogram_quantile(0.95, sum by (le, uri) (rate(http_server_requests_seconds_bucket{application="loaddemo"}[1m])))` | `{{worst URI: ms}}` | `{{TBD}}` |

**Grafana screenshot (Spring dashboard, full run window):**

`{{attach spring-app.png}}`

**Grafana screenshot (K6 dashboard, full run window):**

`{{attach k6-load-test.png}}`

---

## Bottleneck analysis

- **Resource that saturated first:** `{{CPU | GC | DB pool | threads | network | none}}`
- **Evidence:**
  - `{{metric, timestamp, value}}`
  - `{{metric, timestamp, value}}`
- **Client-side vs server-side p95 gap:**
  `k6_http_req_duration_p95 = {{TBD}} ms` vs Spring
  `histogram_quantile(0.95, ...) = {{TBD}} ms`. Interpretation: `{{TBD}}`.
- **Correlated events:** `{{e.g. p95 spike at T+3m20s coincides with full GC and Hikari pending>0}}`

---

## Recommendations

| Priority | Item | Rationale |
| --- | --- | --- |
| P0 | `{{TBD}}` | `{{TBD}}` |
| P1 | `{{TBD}}` | `{{TBD}}` |
| P2 | `{{TBD}}` | `{{TBD}}` |

---

## Re-test plan

- **Change under test:** `{{config / code change to make before next run}}`
- **Scenario to re-run:** `{{smoke -> ramp-up -> stress}}`
- **Success criteria delta:** `{{e.g. p95 < 400 ms at 500 rps}}`
- **Rollback trigger:** `{{condition that aborts the run}}`

---

## Attachments

- k6 summary JSON: `{{path/to/summary.json}}` (produced with `k6 run --summary-export=summary.json ...`)
- Grafana time-range link (K6 dashboard):
  `http://{{grafana-host}}:3000/d/k6-load-test?from={{from-ms}}&to={{to-ms}}`
- Grafana time-range link (Spring dashboard):
  `http://{{grafana-host}}:3000/d/spring-app?from={{from-ms}}&to={{to-ms}}`
- Prometheus range query links: `{{TBD}}`
- App log excerpt (if 5xx observed): `{{path or paste}}`
