#!/usr/bin/env bash
# One Allure report for the whole campaign, labelled from tests/kiwi (enrich_allure.py), with the
# history of the previous report so the trend charts grow run after run.
#   tests/reporting/report.sh ["build name"]     → tests/reporting/allure-report/index.html
set -euo pipefail
cd "$(dirname "$0")"
build="${1:-Campagne locale}"
history=allure-report/history
PYTHONIOENCODING=utf-8 ../kiwi/.venv/Scripts/python ../kiwi/enrich_allure.py \
  --out allure-results --history "$history" --build "$build"
npx allure generate allure-results --clean -o allure-report >/dev/null
echo "Rapport : tests/reporting/allure-report/index.html"
