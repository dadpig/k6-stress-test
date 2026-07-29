# k6-stress-test

K6 load-testing demo — Java 25 + Spring Boot 3.4 + Postgres 16 + Prometheus + Grafana, all in Docker Compose.

## What this is

A self-contained demo stack for exercising a realistic backend (Spring Boot REST API backed by Postgres) with k6 load tests, and watching the results live in Grafana. It exists so QA engineers, SREs, and developers can experiment with k6 scenarios, thresholds, and open-model executors against something more interesting than a static hello-world endpoint. Everything runs locally in Docker — no cloud accounts, no seeded credentials, no external dependencies.

## Architecture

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

k6 posts request/latency series to Prometheus via remote-write. Prometheus also scrapes the Spring Boot app's `/actuator/prometheus` endpoint. Grafana reads both sides from the single Prometheus datasource.

## Prerequisites

- Docker + Docker Compose v2
- ~4 GB free RAM
- Ports 3000, 5432, 8080, 9090 free on the host
- Optionally: a local `k6` binary for host-side runs (not required — the compose runner works)

## Quickstart (the golden path)

1. `cp .env.example .env` (optional — defaults work)
2. `docker compose up -d --build`
3. Wait for health: `docker compose ps` should show `loaddemo-app` and `loaddemo-postgres` as `healthy`
4. Verify the app: `curl -s http://localhost:8080/actuator/health | jq`
5. Verify seed data loaded: `curl -s "http://localhost:8080/api/products?size=1" | jq`
6. Run the primary scenario: `docker compose run --rm k6 run /scripts/scenarios/ramp-up.js`
7. Watch it live: open http://localhost:3000 -> "K6 Load Test" dashboard (anonymous viewer login is enabled)
8. Correlate with app metrics: same Grafana -> "Spring Boot App" dashboard
9. Tear down: `docker compose down -v`

## Scenarios at a glance

| Scenario | Shape | Use case | Command |
|---|---|---|---|
| smoke | 1 VU, 30s (`constant-vus`) | Sanity check before every real run | `docker compose run --rm k6 run /scripts/scenarios/smoke.js` |
| ramp-up | 0 -> 50 -> 200 VUs over 6m (`ramping-vus`) | **Primary demo** — user count is the varying axis | `docker compose run --rm k6 run /scripts/scenarios/ramp-up.js` |
| stress | 10 -> 500 rps over ~5.5m (`ramping-arrival-rate`) | Find the knee of the throughput curve | `docker compose run --rm k6 run /scripts/scenarios/stress.js` |
| spike | 10 -> 300 rps in 10s, hold 1m, drop back (`ramping-arrival-rate`) | Sudden traffic surge / recovery | `docker compose run --rm k6 run /scripts/scenarios/spike.js` |
| soak | 50 rps for 30m (`constant-arrival-rate`, `K6_DURATION` override) | Leak, drift, connection-pool exhaustion | `docker compose run --rm k6 run /scripts/scenarios/soak.js` |

The `k6/run.sh` helper wraps these: `./k6/run.sh ramp-up`, `./k6/run.sh smoke`, etc.

## API endpoints

| Method | Path | Purpose | Sample |
|---|---|---|---|
| GET | `/api/products` | Paged list of products (`Pageable`: `page`, `size`, `sort`) | `curl -s "http://localhost:8080/api/products?size=10"` |
| GET | `/api/products/search` | Search products by name (`q` query param) | `curl -s "http://localhost:8080/api/products/search?q=widget"` |
| GET | `/api/products/{id}` | Single product by id | `curl -s http://localhost:8080/api/products/1` |
| GET | `/api/users/{id}` | Single user by id | `curl -s http://localhost:8080/api/users/1` |
| POST | `/api/users` | Create user (409 on duplicate email) | `curl -s -X POST http://localhost:8080/api/users -H 'content-type: application/json' -d '{"email":"a@example.com","fullName":"A"}'` |
| GET | `/api/orders/{id}` | Single order by id | `curl -s http://localhost:8080/api/orders/1` |
| POST | `/api/orders` | Create order for a user with product line items | `curl -s -X POST http://localhost:8080/api/orders -H 'content-type: application/json' -d '{"userId":1,"items":[{"productId":1,"quantity":2}]}'` |

## Services and ports

| Service | Port | URL | Notes |
|---|---|---|---|
| app | 8080 | http://localhost:8080 | Spring Boot 3.4.13 on Temurin 25; `/actuator/health`, `/actuator/prometheus` |
| postgres | 5432 | `postgresql://localhost:5432/loaddemo` | postgres:16-alpine; volume `postgres-data` |
| prometheus | 9090 | http://localhost:9090 | prom/prometheus v2.55.0; remote-write receiver enabled |
| grafana | 3000 | http://localhost:3000 | grafana/grafana 10.4.5; anonymous Viewer role on |
| k6 | (n/a) | — | grafana/k6:0.54.0; gated by the `runner` compose profile, so it never starts with `docker compose up` |

## Environment configuration

Copy `.env.example` to `.env` and edit if you want to change credentials or ports. Defaults suffice for local runs — every service falls back to the same demo values inside `docker-compose.yml`. The credentials in `.env.example` are demo-only; they are not secrets and must not be reused anywhere real.

Notable envs the compose file plumbs into the `k6` service:

- `BASE_URL=http://app:8080`
- `K6_PROMETHEUS_RW_SERVER_URL=http://prometheus:9090/api/v1/write`
- `K6_PROMETHEUS_RW_TREND_STATS=p(90),p(95),p(99),min,max,avg`
- `K6_PROMETHEUS_RW_STALE_MARKERS=true`
- `K6_OUT=experimental-prometheus-rw`

## Grafana dashboards

Both dashboards are auto-provisioned from `observability/grafana/dashboards/`.

| Dashboard | UID | URL | Shows |
|---|---|---|---|
| K6 Load Test | `k6-load-test` | http://localhost:3000/d/k6-load-test | VUs, RPS, error rate, http_req_duration percentiles, k6 checks pass rate, custom `order_creation_duration`, `orders_created`, `business_errors` |
| Spring Boot App | `spring-app` | http://localhost:3000/d/spring-app | App up, HTTP server request rate, p95 by URI, JVM heap, GC pause time, Hikari active connections |

## Documentation map

- `docs/METRICS.md` — how to read every metric surfaced by k6 and the app.
- `docs/REPORT-TEMPLATE.md` — per-run report template to fill out after a scenario.
- `docs/PRESENTATION.md` — Marp slides for the demo walkthrough.

## Troubleshooting

- **Port already in use.** One of 3000/5432/8080/9090 is bound. `lsof -iTCP:8080 -sTCP:LISTEN` (or the offender), stop the process, or edit the port mapping in `docker-compose.yml`.
- **`app` never goes healthy.** `docker compose logs app` — the healthcheck hits `/actuator/health` and expects `"status":"UP"`. Common causes: Flyway migration failure, Postgres still starting (bump `retries` on the app healthcheck), or the `SPRING_DATASOURCE_*` envs not matching `postgres`.
- **k6 can't reach the app.** Inside compose the URL is `http://app:8080`, not `localhost`. Confirm both containers are on the `loaddemo-net` network (`docker network inspect loaddemo-net`) and that `BASE_URL` is set on the k6 service.
- **Prometheus shows no k6 series.** Two things must be true: Prometheus was started with `--web.enable-remote-write-receiver` (it is, per `docker-compose.yml`), and the k6 run passed `--out experimental-prometheus-rw` with `K6_PROMETHEUS_RW_SERVER_URL` pointing at `http://prometheus:9090/api/v1/write`. Verify from the Prometheus UI at http://localhost:9090 by querying `k6_http_reqs`.
- **Grafana dashboards are empty.** Two usual suspects: the time range is wider than the run (switch to "Last 15 minutes"), or the provisioned datasource uid is missing. All panels reference `{"type":"prometheus","uid":"prometheus"}` — Configuration -> Data sources should list a Prometheus datasource with uid `prometheus`.

## Cleanup

- `docker compose down` — stop containers, keep volumes (`postgres-data`, `prometheus-data`, `grafana-data`).
- `docker compose down -v` — remove volumes for a fully fresh start.

## License / disclaimer

Demo project. Credentials in `.env.example` and `docker-compose.yml` defaults are demo-only. Do not deploy anywhere real.
