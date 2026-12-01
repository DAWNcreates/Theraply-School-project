#!/usr/bin/env bash
# SonarQube analyses (TC-QUAL-001 backend with JaCoCo coverage, TC-QUAL-002 Angular front end).
# Prerequisites: profile "quality" up (http://localhost:9002), SONAR_TOKEN in .env, and a
# coverage report from ./mvnw -Pci verify (target/site/jacoco/jacoco.xml).
#   tests/quality/sonar.sh backend|frontend
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
token="$(grep '^SONAR_TOKEN=' "$root/.env" | cut -d= -f2- | tr -d '\r')"
case "${1:-}" in
  backend)
    cd "$root"
    ./mvnw -B -ntp org.sonarsource.scanner.maven:sonar-maven-plugin:5.8.0.7211:sonar \
      -Dsonar.host.url=http://localhost:9002 -Dsonar.token="$token" \
      -Dsonar.projectKey=theraply-backend -Dsonar.projectName="Theraply backend" \
      -Dsonar.coverage.jacoco.xmlReportPaths=target/site/jacoco/jacoco.xml \
      -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=600
    ;;
  frontend)
    # Scan a clean copy (sources + TypeScript/Angular config): with node_modules in reach, the
    # TypeScript analyser walks it and fails with ENOMEM, whatever the exclusions say.
    copy="$(mktemp -d)"
    trap 'rm -rf "$copy"' EXIT
    cp -r "$root/frontend/src" "$root"/frontend/package.json "$root"/frontend/tsconfig*.json "$root/frontend/angular.json" "$copy/"
    mount="$(cd "$copy" && pwd -W 2>/dev/null || pwd)"
    # --memory: if the scan runs out, only this container fails, not the whole Docker VM.
    MSYS_NO_PATHCONV=1 docker run --rm --memory=2g --add-host host.docker.internal:host-gateway \
      -e SONAR_HOST_URL=http://host.docker.internal:9002 -e SONAR_TOKEN="$token" \
      -v "$mount":/usr/src sonarsource/sonar-scanner-cli:12.2.0.4256_8.1.0 \
      -Dsonar.projectKey=theraply-frontend -Dsonar.projectName="Theraply frontend" \
      -Dsonar.sources=src -Dsonar.exclusions="**/*.spec.ts" -Dsonar.scm.disabled=true \
      -Dsonar.javascript.node.maxspace=1024 \
      -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=600
    ;;
  *) echo "usage: $0 backend|frontend" >&2; exit 2 ;;
esac
