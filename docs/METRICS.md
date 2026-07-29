# METRICS — Reading K6 output and correlating with the Spring app

Reference for QA engineers running the scenarios in `k6/scenarios/` and reading
the two Grafana dashboards under `observability/grafana/dashboards/`. The names
below are the actual metrics emitted by the code in this repo — do not invent
new ones.

---

## 1. K6 built-in metrics

k6 emits these for every run. In the terminal summary they use the raw name
(`http_req_duration`); in Prometheus (via `experimental-prometheus-rw`) they are
suffixed per stat — see section 6.

| Metric | What it is | How to read it | Red flags |
| --- | --- | --- | --- |
| `vus` | Currently active virtual users. | In `ramping-vus` (closed model) this tracks the executor stages. In `ramping-arrival-rate` (open model), k6 spawns VUs on demand up to `maxVUs` to hit the target rate. | Flat `vus == maxVUs` while target rate is not being met = SUT is too slow to keep up. |
| `vus_max` | Ceiling of allocated VUs. | Configured by `preAllocatedVUs` / `maxVUs`. | If `vus` hugs `vus_max` in an open-model test, raise the ceiling or accept the SUT limit. |
| `http_reqs` | Cumulative HTTP request count. | Throughput = `rate(k6_http_reqs_total[1m])`. | Rate plateaus below the arrival target in stress/spike scenarios: the app is the bottleneck. |
| `http_req_duration` (filtered by `{ expected_response:true }`) | End-to-end request latency for non-error responses. Primary latency SLI. | Watch `p(95)` and `p(99)`. Averages hide long tails: with a 5 % error rate at 5 s and 95 % at 50 ms, the average is 297 ms but p95/p99 will scream. The median tracks the "typical" user; p95/p99 tracks the users who churn. | p95 > threshold (500 ms baseline in `k6/lib/config.js`), or the gap between p95 and p99 widens (long-tail latency, GC, connection queuing). |
| `http_req_waiting` | Time-to-first-byte (server processing). | Dominant cost in a healthy request. High and rising → look at the app: DB, CPU, GC. |  |
| `http_req_connecting` | TCP handshake time. | Should be ~0 with keep-alive. | Non-zero and rising → connection reuse broken, SUT refusing connections, or k6 host running out of ephemeral ports. |
| `http_req_tls_handshaking` | TLS negotiation time. | Zero for `http://` (this demo). | Non-zero when it should be zero = misconfiguration. |
| `http_req_sending` | Time writing the request bytes. | Should be sub-ms for JSON payloads used here. | Rising with `http_req_connecting` → k6 host or network saturated. |
| `http_req_receiving` | Time reading the response bytes. | Small unless payloads are large. | Growing without payload growth = k6 host CPU / socket buffer saturated. |
| `http_req_failed` | Fraction of requests marked failed. | Baseline gate in `k6/lib/config.js`: `rate<0.01`. Spike relaxes to `rate<0.05`. | Distinguish: transport errors (timeouts, resets — see `http_req_connecting`), 4xx (client/test-data problem), 5xx (SUT problem). k6 does not split these — cross-check with Spring's `http_server_requests_seconds_count{status=~"5.."}`. |
| `iterations` | Completed default() invocations. | Iterations/sec ≈ throughput / requests-per-iteration. | Falling while `vus` grows = iterations are stalling on I/O. |
| `iteration_duration` | Wall-clock per iteration, including `sleep`. | Useful for closed-model scenarios (`ramp-up.js`) where think-time is baked in. |  |
| `data_sent`, `data_received` | Bytes over the wire. | Sanity check: multiply by RPS and compare with your NIC. | Egress saturation on the k6 host will show up here first. |
| `checks` | Pass rate of `check(...)` assertions. | Base threshold: `rate>0.99`. | Dropping <99 % during a run means responses no longer match what the tests expected — often the first symptom of a bad deploy. |
| `dropped_iterations` | Iterations the arrival-rate scheduler could not start (VU pool exhausted or gracefulStop reached). | Only meaningful in open-model executors (`ramping-arrival-rate`, `constant-arrival-rate`). | Any non-zero value is a warning: k6 is not applying the load you asked for. Raise `preAllocatedVUs` / `maxVUs`, or accept the SUT can't sustain the rate. |

**Arrival-model vs closed-model.** `ramp-up.js` uses `ramping-vus` (closed
model): if the SUT slows down, iterations block and effective RPS drops.
`stress.js`, `spike.js`, `soak.js` use `*-arrival-rate` (open model): k6 keeps
firing requests at the configured rate independent of latency. Open model is
what you want for capacity testing — a slow app produces a growing queue and
`dropped_iterations`, not a self-throttled test.

---

## 2. Custom metrics defined in `k6/lib/metrics.js`

These are the only custom metrics the scripts emit. Names are exact.

| Metric | Type | Emitted from | Fires when | Threshold | Alarming trend |
| --- | --- | --- | --- | --- | --- |
| `order_creation_duration` | Trend (ms) | `recordOrderResult(res)` in `k6/lib/metrics.js` | `POST /api/orders` returned `201`. Records `res.timings.duration`. | `p(95)<800` in `ramp-up.js`. Other scenarios inherit the baseline. | p95 climbing while `http_req_duration_p95` on other endpoints stays flat = write path (DB, transaction, order-specific lock) is the bottleneck. |
| `orders_created` | Counter | Same helper. | Every successful `POST /api/orders`. | `count>0` in `ramp-up.js` — a smoke gate that the write path was exercised at all. | Zero when the scenario includes an order group = every POST failed; check `business_errors` and the app logs. |
| `business_errors` | Rate | `recordOrderResult`, `recordUserResult`, `recordReadResult` | 1 when a response is `>=400` and NOT an expected `409` on `POST /users` (duplicate email). 0 otherwise. | `rate<0.05` (ramp-up, stress), `rate<0.02` (soak), `rate<0.10` (spike). | Diverges from `http_req_failed`: `business_errors` is stricter (it counts every unexpected 4xx/5xx), `http_req_failed` respects k6's `expected_response` tag. A gap points to responses k6 accepted at transport level but the business considers wrong. |

The Trend `order_creation_duration` is constructed with `isTime = true`
(`new Trend(..., true)`) so k6 formats it in ms/s in the terminal summary.

---

## 3. Thresholds & CI gating

k6 thresholds are declared in the `options.thresholds` block of each scenario.
Syntax examples that appear in this repo:

```js
// from k6/lib/config.js
http_req_failed:   ['rate<0.01'],       // fewer than 1 % failed requests
http_req_duration: ['p(95)<500',        // p95 latency under 500 ms
                    'p(99)<1000'],      // p99 latency under 1 s
checks:            ['rate>0.99'],       // >99 % of check() assertions pass

// from k6/scenarios/ramp-up.js
order_creation_duration: ['p(95)<800'], // write-path budget
business_errors:         ['rate<0.05'],
orders_created:          ['count>0'],
```

Tagged thresholds (not currently used, but a useful pattern for the URL tags in
`params({ tags: { name: 'GET /products' } })`):

```js
'http_req_duration{name:GET /products}': ['p(95)<300'],
```

**Exit code.** When k6 finishes, any threshold that failed causes `k6 run` to
exit non-zero. That is the CI signal — no extra scripting needed.

**GitHub Actions gate example:**

```yaml
- name: k6 smoke
  run: |
    k6 run --quiet --summary-export=summary.json k6/scenarios/smoke.js || exit 1

- name: k6 ramp-up (perf gate)
  run: |
    k6 run --quiet \
      -e K6_BASE_URL=http://localhost:8080 \
      --summary-export=ramp-up-summary.json \
      k6/scenarios/ramp-up.js
    # k6's own non-zero exit fails the job; nothing else needed.
```

Attach `summary.json` as a build artifact so the report template in
`docs/REPORT-TEMPLATE.md` can be filled in from it.

---

## 4. Spring Boot / Micrometer side

`app/src/main/resources/application.yml` exposes:

```yaml
management:
  endpoints.web.exposure.include: health,prometheus,info,metrics
  metrics:
    distribution.percentiles-histogram.http.server.requests: true
    tags.application: loaddemo
```

Every server-side metric therefore carries `application="loaddemo"` and the
HTTP request timer is exported as a histogram (`_bucket`), which is what
`histogram_quantile` needs.

| Family | Prometheus metric | Useful queries | What it tells you |
| --- | --- | --- | --- |
| HTTP requests | `http_server_requests_seconds_count`, `http_server_requests_seconds_bucket`, `_sum` | `sum by (uri, method, status) (rate(http_server_requests_seconds_count{application="loaddemo"}[1m]))` — per-endpoint RPS.<br>`histogram_quantile(0.95, sum by (le, uri) (rate(http_server_requests_seconds_bucket{application="loaddemo"}[1m])))` — p95 by URI. | Server-side latency and RPS split by URI, method, status. The two panels in `spring-app.json` already use these. |
| JVM heap | `jvm_memory_used_bytes{area="heap"}` | `sum by (id) (jvm_memory_used_bytes{area="heap",application="loaddemo"})` | Heap pressure. During soak, monotonically rising Old Gen after full GCs = leak. |
| GC | `jvm_gc_pause_seconds_count`, `_sum`, `_max` | `rate(jvm_gc_pause_seconds_sum{application="loaddemo"}[1m])` — seconds spent in GC per second (fraction of wall-clock).<br>`jvm_gc_pause_seconds_max` for worst pause. | If `rate(_sum) > 0.05` (>5 % of wall-clock in GC) latency will suffer. Full-GC spikes correlate with latency saw-tooths. |
| DB pool | `hikaricp_connections_active`, `hikaricp_connections_pending`, `hikaricp_connections_idle`, `hikaricp_connections_max` | `hikaricp_connections_active{application="loaddemo"}` and `hikaricp_connections_pending{application="loaddemo"}` | Active pegged at max + pending > 0 = pool saturated. This is the classic "p95 rises while CPU stays flat" story. |
| Threads | `jvm_threads_live_threads` | `jvm_threads_live_threads{application="loaddemo"}` | Tomcat worker growth. Runaway growth = threads blocked (usually on DB or downstream). |
| CPU | `process_cpu_usage`, `system_cpu_usage` | `process_cpu_usage{application="loaddemo"}` | Approaching 1.0 = single-container CPU saturated. `system_cpu_usage` includes noisy neighbours. |

---

## 5. Reading the two dashboards

### `observability/grafana/dashboards/k6-load-test.json`

| Panel | Query | Good run | Trouble |
| --- | --- | --- | --- |
| Virtual Users (current) | `k6_vus` | Follows the scenario's stage curve. | Flat at `maxVUs` in an open-model run = SUT saturated. |
| Requests/sec | `sum(rate(k6_http_reqs_total[1m]))` | Tracks the arrival target. | Plateau below the target rate. |
| Error rate | `k6_http_req_failed_rate` | Green (`<1 %`). | Yellow (`>=1 %`) / red (`>=5 %`). |
| Iterations/sec | `sum(rate(k6_iterations_total[1m]))` | Roughly proportional to RPS. | Divergence from RPS suggests iterations are stalling. |
| HTTP request duration percentiles (avg / p95 / p99) | `k6_http_req_duration_avg`, `_p95`, `_p99` | Percentiles under the scenario's threshold, gap between p95 and p99 narrow. | Widening tail = per-request contention (GC, locks). |
| HTTP request duration p95 (histogram) | `histogram_quantile(0.95, sum(rate(k6_http_req_duration_seconds_bucket[1m])) by (le))` | Matches the pre-aggregated p95. Requires `K6_PROMETHEUS_RW_TREND_AS_NATIVE_HISTOGRAM=true`. | No data = env var not set; use the pre-aggregated panel instead. |
| Requests per second by endpoint | `sum by (name) (rate(k6_http_reqs_total[1m]))` | Split reflects the scenario's traffic mix (e.g. 60/20/15/5 in ramp-up). | One endpoint dominates unexpectedly → data generator drift. |
| Checks pass rate | `k6_checks_rate` | At or near 1.0. | Any dip = response shape or status changed. |
| Custom: orders created / min | `rate(k6_orders_created_total[1m]) * 60` | Rises with load, tracks the `order` traffic share. | Flatlines while browse RPS grows = write path failing silently. |
| Custom: order creation duration p95 | `k6_order_creation_duration_p95` | Under 800 ms (ramp-up threshold). | Rising ahead of `http_req_duration_p95` = write-specific slowdown. |

### `observability/grafana/dashboards/spring-app.json`

| Panel | Query | Good run | Trouble |
| --- | --- | --- | --- |
| Up | `up{job="spring-boot-app"}` | 1. | 0 = scrape failing; nothing else on this dashboard is trustworthy. |
| HTTP server requests rate | `sum by (uri, method, status) (rate(http_server_requests_seconds_count{application="loaddemo"}[1m]))` | Mirrors the k6 RPS panel, split by URI. | 5xx series appearing = server errors; 4xx surge on POSTs = test-data collision. |
| HTTP server p95 duration by URI | `histogram_quantile(0.95, sum by (le, uri) (rate(http_server_requests_seconds_bucket{application="loaddemo"}[1m])))` | Under the k6 p95 (client-side is always higher). | One URI dominates → localised bottleneck (usually `POST /orders`). |
| JVM heap used | `jvm_memory_used_bytes{area="heap",application="loaddemo"}` | Saw-tooth around a stable ceiling. | Monotonic rise across a soak = leak. |
| GC pause time | `rate(jvm_gc_pause_seconds_sum{application="loaddemo"}[1m])` | Well under 0.05. | Spikes coincident with latency spikes = GC-driven tail. |
| Hikari active connections | `hikaricp_connections_active{application="loaddemo"}` | Under the pool max, headroom visible. | Pegged at max, `hikaricp_connections_pending > 0` = pool exhausted. |
| Threads live | `jvm_threads_live_threads{application="loaddemo"}` | Bounded, plateaus. | Unbounded growth = threads blocked. |

---

## 6. Prometheus remote-write naming

k6's `experimental-prometheus-rw` output does not preserve raw sample values —
it emits pre-aggregated series. `docker-compose.yml` sets:

```
K6_OUT=experimental-prometheus-rw
K6_PROMETHEUS_RW_SERVER_URL=http://prometheus:9090/api/v1/write
K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),min,max,avg
K6_PROMETHEUS_RW_STALE_MARKERS=true
```

Naming conventions actually used by these dashboards:

| k6 metric type | Prom name pattern | Example |
| --- | --- | --- |
| Trend | `k6_<name>_<stat>` — one series per stat in `K6_PROMETHEUS_RW_TREND_STATS` | `k6_http_req_duration_p95`, `k6_http_req_duration_avg`, `k6_order_creation_duration_p95` |
| Counter | `k6_<name>_total` | `k6_http_reqs_total`, `k6_iterations_total`, `k6_orders_created_total` |
| Rate | `k6_<name>_rate` | `k6_http_req_failed_rate`, `k6_checks_rate`, `k6_business_errors_rate` |
| Gauge | `k6_<name>` | `k6_vus`, `k6_vus_max` |

Optional: with `K6_PROMETHEUS_RW_TREND_AS_NATIVE_HISTOGRAM=true`, k6 emits
`k6_http_req_duration_seconds` as a native histogram (buckets), and the
histogram panel in `k6-load-test.json` uses
`histogram_quantile(0.95, sum(rate(k6_http_req_duration_seconds_bucket[1m])) by (le))`.
This env var is not set by default in `docker-compose.yml` — set it if you want
that panel populated.

Cross-reference with the terminal summary: the k6 CLI prints `http_req_duration
... avg=... p(95)=...` in ms; Prometheus stores those same values as separate
series suffixed `_avg`, `_p95`, etc. Same numbers, different plumbing.

---

## 7. Correlating client-side vs server-side p95

Two queries, same time window:

```promql
# Client-side (k6, includes network + queue)
k6_http_req_duration_p95

# Server-side (Spring, request-processing only)
histogram_quantile(0.95,
  sum by (le, uri) (rate(http_server_requests_seconds_bucket{application="loaddemo"}[1m])))
```

Interpretation:

- **k6 p95 ≈ Spring p95.** Healthy. Network and queuing add negligible cost.
- **k6 p95 >> Spring p95.** The gap is on the wire or in the k6 process:
  connection queuing on the SUT socket, k6 host CPU saturation
  (`http_req_sending`/`_receiving` will confirm), or NIC/loopback saturation.
  In this docker-compose setup, everything is on one host, so a large gap
  usually means k6 itself is the bottleneck — check that the k6 container has
  CPU headroom.
- **Spring p95 > k6 p95.** Extremely rare and usually a labelling artefact
  (comparing all-URIs k6 against one URI Spring). Re-align the queries.

---

## 8. Bottleneck decision tree

| Symptom | First suspect | Where to look |
| --- | --- | --- |
| p95 rises, error rate flat, app CPU low | DB connection pool | `hikaricp_connections_active` pegged at max, `hikaricp_connections_pending > 0`. Increase pool or fix long-running queries. |
| p95 rises, error rate flat, app CPU high | App CPU or GC | `process_cpu_usage` near 1.0, or `rate(jvm_gc_pause_seconds_sum) > 0.05`. Profile the app or raise heap. |
| Error rate spikes with 5xx | App-side failure | `http_server_requests_seconds_count{status=~"5.."}`, then app logs. Correlate with GC pauses and thread count. |
| Error rate spikes with 4xx | Test data or contract | `k6_business_errors_rate` diverging from `k6_http_req_failed_rate`. Inspect `POST /orders` / `POST /users` payloads: duplicate keys, missing IDs. Note: `POST /users` 409 is expected and NOT counted as a business error (`recordUserResult` in `k6/lib/metrics.js`). |
| k6 `dropped_iterations > 0` | k6 can't apply target load | Raise `preAllocatedVUs` / `maxVUs` in the scenario. If VUs are already near `maxVUs`, the SUT is the limit — record the observed ceiling. |
| Latency fine, orders_created flat | Silent write-path failure | Check `k6_business_errors_rate` and Spring 5xx on `POST /orders`. |
| p95 saw-tooths in soak | GC or cache churn | Line up `jvm_gc_pause_seconds` and `jvm_memory_used_bytes` peaks with the latency spikes. |
| Threads climb without bound | Blocked workers | `jvm_threads_live_threads` rising while RPS is flat. Usually blocked on DB or downstream. |
