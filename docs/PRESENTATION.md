---
marp: true
theme: default
paginate: true
size: 16:9
---

# K6 Load Testing on a Realistic Stack

Spring Boot 3.4 + Postgres 16, driven by k6, observed in Grafana.

Presenter: _your name here_

<!-- Speaker notes: Set expectations up front. This is not a slide deck about k6 syntax; it is a demonstration of how a real load-test rig hangs together and how to interpret what you see when it runs. The whole stack is a single `docker compose up`, so we can jump to the terminal at any point. Aim for a 25-30 minute talk with 5-10 minutes of Q&A. -->

---

## Agenda

- Why load test
- What k6 is
- The demo stack
- Live run + interpretation
- Q&A

<!-- Speaker notes: Signal the flow. Say you are going to spend most of the time on the live run and interpretation, because that is where load testing usually goes wrong for people. The rest is context so nobody is lost when we switch tabs. -->

---

## Why load test

- **Business risk.** A checkout that survives a demo does not survive a launch. You need evidence, not vibes, before an event.
- **Capacity planning.** You size infrastructure to a curve, not a single number. Find the knee before finance asks about it.
- **Regression prevention.** A p95 that quietly slips 40 ms per release is a slow leak. Gate every merge on a threshold so drift shows up as a red build, not a Sunday page.

<!-- Speaker notes: Keep this tight. The audience probably agrees load testing matters; do not oversell it. The point is to tie each bullet to something they will care about: an incident they have lived through, an over-provisioned cluster, a slow-drift regression that only surfaced under peak. If someone challenges "why not just watch prod?", the answer is: you cannot roll back a fire; load testing gives you the same signal a week early. -->

---

## What k6 is

- Grafana OSS, single binary, Go under the hood.
- Scenarios are plain JavaScript — no npm, no TypeScript, no build step.
- Runs anywhere: laptop, CI, Kubernetes, Grafana Cloud.
- Open-model executors (`ramping-arrival-rate`, `constant-arrival-rate`) decouple target RPS from response latency — the missing piece in older tools.
- Threshold-driven: pass/fail on `p95`, error rate, or custom metrics gives you a real CI gate.

<!-- Speaker notes: If the room is JMeter-heavy, call out the open-model executors specifically — that is the honest reason to switch. Closed-model tools slow down when the system under test slows down, which masks the failure. Point out that k6 exits non-zero on threshold breach; that is what makes it a CI citizen. Do not dwell on syntax; there is a live script in a few slides. -->

---

## The demo stack

```
                        remote-write
        +----------+  ------------------->  +--------------+
        |    k6    |                        |  Prometheus  |  <---+
        | (runner) |                        |  :9090       |      |
        +----+-----+                        +------+-------+      |
             |                                     ^              |
             | HTTP                                | scrape       |
             v                                     | /actuator/   |
        +----+-------+   JPA/JDBC   +--------+     | prometheus   |
        | Spring App | -----------> | Postgres|    |              |
        | :8080      |              | :5432   |    |              |
        +------------+              +---------+    |              |
                                                   |              |
                                            +------+-------+      |
                                            |   Grafana    | -----+
                                            |   :3000      |
                                            +--------------+
```

<!-- Speaker notes: Trace the arrows. k6 pushes its own metrics to Prometheus over remote-write, which is the trick that lets us plot client-side latency in the same dashboard as server-side latency. Prometheus scrapes the app's Micrometer endpoint on the other side. Grafana reads both from one datasource, which is why we can correlate client p95 against Hikari saturation on a single time cursor. -->

---

## Scenarios

| Scenario | Shape |
|---|---|
| smoke | 1 VU, 30s |
| ramp-up | 0 -> 50 -> 200 VUs over 6m (primary demo) |
| stress | 10 -> 500 rps over ~5.5m |
| spike | 10 -> 300 rps in 10s, hold 1m, drop back |
| soak | 50 rps for 30m (override with `K6_DURATION`) |

<!-- Speaker notes: Frame these as five questions, not five scripts. Smoke: does the app respond at all? Ramp-up: at what user count does it start hurting? Stress: what is the throughput ceiling? Spike: does it survive a burst and recover? Soak: does anything drift over time? A mature suite runs smoke on every commit, ramp-up on every PR to main, stress on a nightly cadence, and soak weekly. -->

---

## Ramp-up profile explained

- Executor: `ramping-vus` (closed model — user count is the interesting variable).
- Stages: `0 -> 50 VUs (1m) -> 200 VUs (2m) -> hold 200 (2m) -> 0 (1m)`.
- Traffic mix per iteration: 60% browse, 20% search, 15% place order, 5% create user.
- Thresholds gate `http_req_duration{p95}`, `order_creation_duration`, `business_errors`.
- Chosen as the primary demo because the VU curve is easy to read on the dashboard.

<!-- Speaker notes: Explain the mix. This is a synthetic read-heavy workload with a modest write component — the shape of a typical catalog app. If you have a real production traffic model, you swap the ratios and the endpoints; the rest of the harness does not change. Emphasize that closed-model is deliberate here: for the demo we want the audience to *see* users piling up on the dashboard. Stress and spike use open-model executors instead. -->

---

## Reading the numbers

| Metric | What it tells you |
|---|---|
| `http_req_duration` p95/p99 | User-facing latency; the number your SLO is written in |
| `http_reqs` (rate) | Achieved RPS — compare to what you asked for |
| `http_req_failed` rate | Error rate from the client's perspective (all non-2xx/3xx) |
| `checks` pass rate | Semantic correctness, not just status codes |
| `iteration_duration` | End-to-end scenario cost; watch when think-time is on |

<!-- Speaker notes: The trap for new k6 users is looking only at the avg latency in the summary line. Avg lies. Talk in percentiles. p95 is the SLO number, p99 is the tail that pages you at 3 AM. And distinguish `http_req_failed` (transport / status) from `checks` (semantic) — a 200 response with a broken body passes the former and fails the latter. That is why we keep both. -->

---

## Thresholds = CI gates

```js
export const options = {
  thresholds: {
    'http_req_duration{expected_response:true}': ['p(95)<500'],
    'http_req_failed': ['rate<0.01'],
    'order_creation_duration': ['p(95)<800'],
    'business_errors': ['rate<0.05'],
  },
};
```

Threshold breach -> k6 exits non-zero -> CI fails.

<!-- Speaker notes: This is the whole point. Everything else is instrumentation; the threshold is the assertion. When someone asks "how do we make load testing part of our pipeline?", the answer is this block. Also mention: pick threshold values from actual production percentiles, not from wishful thinking. A 500 ms p95 target is worthless if prod is already at 600. -->

---

## Live demo — start

Terminal 1:

```bash
docker compose up -d --build
docker compose ps    # wait for app + postgres to show healthy
curl -s http://localhost:8080/actuator/health | jq
```

Terminal 2 / browser: open http://localhost:3000 -> **K6 Load Test** dashboard, set time range to "Last 15 minutes", auto-refresh 5s.

<!-- Speaker notes: Do this before the talk starts if you can — the first `docker compose up --build` pulls Temurin 25 and can take a couple of minutes. Have the Grafana dashboard already open in a browser tab. Explain that anonymous viewer login is on, so no password prompt. If the healthcheck is slow, use the pause to say a few words about Flyway migrations seeding the demo data. -->

---

## Live demo — run ramp-up

```bash
docker compose run --rm k6 run /scripts/scenarios/ramp-up.js
```

Or via the helper:

```bash
./k6/run.sh ramp-up
```

Total run time: ~6 minutes.

<!-- Speaker notes: While the run starts, narrate what to look at first: the VU line on the dashboard climbing in stages. Do not stare at the terminal; the interesting story is in Grafana. If someone asks about the `--out experimental-prometheus-rw` flag, explain it is the mechanism that gets k6's own metrics into the Prometheus you saw in the diagram. -->

---

## What to watch

- **k6 dashboard:** VUs, RPS, error rate, `http_req_duration` p95/p99, checks pass rate.
- **Spring Boot App dashboard:** HTTP server request rate, p95 by URI, JVM heap, GC pause time, Hikari active connections.
- Line up a time cursor across both dashboards — Grafana lets you shift-click a range on one and reuse it on the other.

<!-- Speaker notes: This slide is your "look here" cheat sheet during the demo. Show the two dashboards side by side if the projector will do it. The Hikari panel is the one that usually surprises people — you can visibly see the pool saturate before latency starts climbing, which is the earliest actionable signal. -->

---

## Correlating client and server

- **Client p95** (k6, `http_req_duration`) includes network + server time.
- **Server p95** (Micrometer, `http_server_requests_seconds`) is service-time only.
- Divergence between the two = time spent in the client stack, the loopback, or a queue we did not instrument.
- When the Hikari pool saturates, server p95 rises first; when the app runs out of Tomcat worker threads, client p95 rises first — the shape tells you where to dig.

<!-- Speaker notes: This is the pay-off slide. The reason we bothered wiring both sides into one Prometheus is so a single time cursor tells you *where* the latency lives. If both curves rise together, the problem is downstream of the app; if only the client rises, the app or its front door is queuing. Practise saying this in one breath; it is the most senior-sounding thing in the talk. -->

---

## Custom metrics

- `order_creation_duration` (Trend, ms) — captures latency of successful `POST /api/orders` only, so it is not diluted by fast reads or 4xx failures.
- `orders_created` (Counter) — every 201 from `POST /api/orders`; feeds business-throughput reporting.
- `business_errors` (Rate) — 4xx/5xx that are not the expected 409 duplicate email; keeps intentional conflicts out of the error signal.

<!-- Speaker notes: These exist because k6's built-in metrics are too coarse for a mixed workload. `http_req_duration` averaged over all endpoints tells you nothing when 80% of traffic is fast reads. Custom Trend / Counter / Rate types let us gate on the interaction that actually matters. The 409-on-duplicate carve-out is a nice example: intentional business responses should not pollute the error rate. -->

---

## Interpretation — good vs bad

| Signal | Good | Bad |
|---|---|---|
| p95 as VUs climb | Flat or gently rising | Hockey-sticks past a specific VU count |
| Error rate | Below threshold, unchanged with load | Rises with load — capacity limit |
| Hikari active | Well under `maximum-pool-size` | Pegged at max = pool exhaustion |
| Heap after run | Returns to baseline | Stays elevated = leak candidate |
| p99 vs p95 gap | Small, stable | Widens under load = tail latency problem |

<!-- Speaker notes: Have a specific example ready of each "bad" pattern. The p99 gap is the subtle one — a healthy service has a p99 that is maybe 2-3x p95; when it opens to 10x under load, something is queuing (GC pause, lock contention, a slow dependency). Do not promise you can always diagnose the cause from the dashboard alone; the dashboard tells you *where* to attach a profiler. -->

---

## Next steps

- Run soak nightly in CI with `K6_DURATION=1h` — cheapest leak detector you will ever own.
- Tune thresholds against last month's production p95, not against aspirations.
- Distribute the run — a single k6 process caps out; k6 supports distributed execution and Grafana Cloud handles the fan-out.
- Add scenario-per-endpoint drill-downs when a specific route becomes suspicious.
- Feed the output into the report template in `docs/REPORT-TEMPLATE.md` after every run so results are comparable.

<!-- Speaker notes: End with concrete moves the audience can make on Monday. The soak-in-CI point is the highest-leverage one for most teams — it costs an hour of CI time per night and catches almost every memory leak before it reaches production. If asked about distributed k6, keep it short: single binary is fine up to ~40k RPS on a beefy laptop; beyond that you need horizontal fan-out. -->

---

## Q&A

Thanks.

Repo: _link to this repository_

<!-- Speaker notes: Anticipated questions: (1) "Why k6 over JMeter / Gatling / Locust?" — open-model executors, JS is more readable than Groovy or Scala DSLs, single binary, Prometheus native. (2) "Does it work against a production endpoint?" — yes but never without written approval; add auth headers via env vars, never in the script. (3) "How do we integrate with our SLO tooling?" — thresholds are the CI contract; downstream, ship the Prometheus series to the same store your SLOs read from. Leave 5-10 minutes; if the room is quiet, seed a question with "the one I always get is..." -->
