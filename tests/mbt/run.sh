#!/usr/bin/env bash
# Runs the model-based tests on Java 21 (GraphWalker 4.3.3 cannot run on Java 22+) in a pinned
# Maven container, against the test stack.   tests/mbt/run.sh [apiUrl]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
api="${1:-http://host.docker.internal:18080}"
if [ -f /.dockerenv ]; then mount=(--volumes-from "$HOSTNAME"); dir="$here"; else mount=(-v "$here":/mbt); dir=/mbt; fi
MSYS_NO_PATHCONV=1 docker run --rm --add-host host.docker.internal:host-gateway \
  "${mount[@]}" -v theraply-m2:/root/.m2 -w "$dir" maven:3.9.9-eclipse-temurin-21 \
  mvn -B -ntp test -Dtheraply.apiUrl="$api"
