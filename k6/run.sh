#!/usr/bin/env bash
# Host-side helper — run any scenario by name via docker-compose.
#
# Usage:
#   ./run.sh smoke
#   ./run.sh ramp-up
#   ./run.sh stress
#   ./run.sh spike
#   ./run.sh soak
#
# Extra k6 flags may be appended, e.g.:
#   ./run.sh ramp-up --quiet
#
# The compose file wires K6_PROMETHEUS_RW_SERVER_URL / K6_PROMETHEUS_RW_TREND_STATS
# into the `k6` service so scripts publish to Prometheus remote-write.

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <scenario> [extra k6 args...]" >&2
  echo "Scenarios: smoke | ramp-up | stress | spike | soak" >&2
  exit 1
fi

SCENARIO="$1"
shift

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
SCENARIO_FILE="${SCRIPT_DIR}/scenarios/${SCENARIO}.js"

if [[ ! -f "${SCENARIO_FILE}" ]]; then
  echo "Unknown scenario: ${SCENARIO} (no file at ${SCENARIO_FILE})" >&2
  exit 1
fi

# Prefer the compose service if it exists; otherwise fall back to a bare k6 CLI
# on the host so this script is still useful without docker.
if command -v docker &>/dev/null && docker compose config --services 2>/dev/null | grep -qx k6; then
  exec docker compose run --rm k6 run \
    --out experimental-prometheus-rw \
    "/scripts/scenarios/${SCENARIO}.js" "$@"
elif command -v k6 &>/dev/null; then
  echo "docker compose k6 service not found — running local k6 binary against http://localhost:8080" >&2
  exec env K6_BASE_URL="${K6_BASE_URL:-http://localhost:8080}" \
    k6 run "${SCENARIO_FILE}" "$@"
else
  echo "Neither docker compose k6 service nor a local k6 binary is available." >&2
  exit 1
fi
