#!/usr/bin/env bash
# OWASP ZAP against the LOCAL test stack only (TEST_STRATEGY.md rule 4). Never point it elsewhere.
#   tests/security/zap.sh baseline      TC-SEC-001: passive scan of the front end (14200)
#   tests/security/zap.sh api-patient   TC-SEC-002: active API scan from OpenAPI, patient token
#   tests/security/zap.sh api-admin     TC-SEC-002: same with an administrator token
set -euo pipefail
mode="$1"
here="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
api="http://localhost:18080/api/v1"
target_host="host.docker.internal"
mkdir -p "$(dirname "$0")/reports"

token() {
  curl -s -X POST "$api/auth/login" -H 'Content-Type: application/json' -d "$1" |
    node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.parse(s).accessToken))"
}

auth_options() {
  # Adds the bearer token to every request ZAP sends (replacer rule).
  echo "-config replacer.full_list(0).description=auth -config replacer.full_list(0).enabled=true \
-config replacer.full_list(0).matchtype=REQ_HEADER -config replacer.full_list(0).matchstr=Authorization \
-config replacer.full_list(0).regex=false -config replacer.full_list(0).replacement=Bearer\ $1"
}

run() {
  # Inside a container (Jenkins) the workspace is not a host path: share its volumes, copy back.
  if [ -f /.dockerenv ]; then
    MSYS_NO_PATHCONV=1 docker run --rm --add-host "$target_host:host-gateway" --volumes-from "$HOSTNAME" \
      zaproxy/zap-stable:2.16.1 sh -c "mkdir -p /zap/wrk && cd /zap/wrk && $* ; cp -r /zap/wrk/. '$here/reports/'" || true
  else
    MSYS_NO_PATHCONV=1 docker run --rm --add-host "$target_host:host-gateway" \
      -v "$here/reports":/zap/wrk:rw zaproxy/zap-stable:2.16.1 "$@" || true
  fi
}

case "$mode" in
  baseline)
    run zap-baseline.py -t "http://$target_host:14200" -r baseline.html -J baseline.json -I
    ;;
  api-patient)
    email="zap-patient-$(date +%s)@example.test"
    curl -s -o /dev/null -X POST "$api/auth/register" -H 'Content-Type: application/json' -d \
      "{\"email\":\"$email\",\"password\":\"correct-horse-battery-staple\",\"role\":\"PATIENT\",\"locale\":\"fr\",\"timeZone\":\"Europe/Paris\",\"country\":\"FR\",\"dateOfBirth\":\"1995-05-05\",\"acceptedConsents\":[\"TERMS\",\"PRIVACY\"]}"
    t=$(token "{\"email\":\"$email\",\"password\":\"correct-horse-battery-staple\"}")
    run zap-api-scan.py -t "http://$target_host:18080/v3/api-docs" -f openapi -O "http://$target_host:18080" \
      -r api-patient.html -J api-patient.json -I -z "$(auth_options "$t")"
    ;;
  api-admin)
    t=$(token '{"email":"admin@example.test","password":"demo-admin-password-2026"}')
    run zap-api-scan.py -t "http://$target_host:18080/v3/api-docs" -f openapi -O "http://$target_host:18080" \
      -r api-admin.html -J api-admin.json -I -z "$(auth_options "$t")"
    ;;
  *) echo "usage: $0 baseline|api-patient|api-admin" >&2; exit 2 ;;
esac
echo "Reports in tests/security/reports/"
