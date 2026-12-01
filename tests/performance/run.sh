#!/usr/bin/env bash
# Runs one JMeter plan in a container against the test stack and writes the HTML dashboard.
#   tests/performance/run.sh booking        (plans: login matching booking dashboard rag)
# Prerequisites: test stack up (profile app), node tests/performance/prepare.mjs done.
set -euo pipefail
plan="$1"
here="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
out="resultats/$plan"
rm -rf "$(dirname "$0")/$out"
# Inside a container (Jenkins) the workspace is not a host path: share its volumes instead.
if [ -f /.dockerenv ]; then mount=(--volumes-from "$HOSTNAME"); perf="$here"; else mount=(-v "$here":/perf); perf=/perf; fi
MSYS_NO_PATHCONV=1 docker run --rm \
  --add-host host.docker.internal:host-gateway \
  "${mount[@]}" -w "$perf" \
  alpine/jmeter:5.6.3 \
  -n -t "$perf/$plan.jmx" \
  -JHOST="${THERAPLY_HOST:-host.docker.internal}" -JPORT="${THERAPLY_PORT:-18080}" -JDATA="$perf/data" \
  -l "$perf/$out/results.jtl" -e -o "$perf/$out/dashboard" -j "$perf/$out/jmeter.log"
echo "Dashboard: tests/performance/$out/dashboard/index.html"
