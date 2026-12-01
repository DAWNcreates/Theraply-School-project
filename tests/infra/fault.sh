#!/usr/bin/env bash
# Real fault injection on the test stack's API (no mocks): restarts it with a broken provider.
#   tests/infra/fault.sh llm-down          invalid Ollama Cloud key  (TC-API-IA-018, TC-ACC-NF-008)
#   tests/infra/fault.sh embeddings-down   unreachable embeddings    (TC-API-IA-003)
#   tests/infra/fault.sh restore           back to the configuration in .env
set -euo pipefail
cd "$(dirname "$0")/../.."
compose=(docker compose -f tests/infra/docker-compose.test.yml --env-file .env --profile app)

case "${1:-}" in
  llm-down) THERAPLY_OLLAMA_API_KEY="invalid-key-fault-injection" "${compose[@]}" up -d app ;;
  embeddings-down) THERAPLY_EMBEDDINGS_URL="http://host.docker.internal:9/v1/embeddings" "${compose[@]}" up -d app ;;
  restore) "${compose[@]}" up -d app ;;
  *) echo "usage: $0 llm-down|embeddings-down|restore" >&2; exit 2 ;;
esac

for _ in $(seq 1 60); do
  curl -s -m 5 http://localhost:18080/actuator/health/readiness | grep -q '"UP"' && { echo "API ready ($1)"; exit 0; }
  sleep 5
done
echo "API not ready after 5 minutes" >&2
exit 1
