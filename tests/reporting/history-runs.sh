#!/usr/bin/env bash
# Re-runs the automated suites N times so Allure (trends) and Kiwi (one build per run) show a
# history, not a single point. Each run: JUnit suite, deployed campaign (real AI), Playwright,
# GraphWalker, then the Allure report with the previous history, then the push to Kiwi.
#   tests/reporting/history-runs.sh [N=3]       (test stack up: profile app)
set -uo pipefail
cd "$(dirname "$0")/../.."
export JAVA_HOME="${JAVA_HOME:-/c/Program Files/Eclipse Adoptium/jdk-25.0.4.101-hotspot}"
runs="${1:-3}"
stamp() { date '+%H:%M:%S'; }
for i in $(seq 1 "$runs"); do
  echo "$(stamp) === exécution $i/$runs"
  rm -rf target/allure-results tests/mbt/target/allure-results tests/e2e/rapports/allure-results tests/e2e/rapports/junit-ia.xml
  ./mvnw -B -ntp test > "tests/reporting/run-$i-junit.log" 2>&1
  echo "$(stamp) JUnit : $(grep -E 'Tests run: [0-9]+, Failures' "tests/reporting/run-$i-junit.log" | tail -1)"
  ./mvnw -B -ntp -Pcampaign test > "tests/reporting/run-$i-campaign.log" 2>&1
  echo "$(stamp) campagne : $(grep -E 'Tests run: [0-9]+, Failures' "tests/reporting/run-$i-campaign.log" | tail -1)"
  (cd tests/e2e && THERAPLY_WEB_URL=http://localhost:14200 THERAPLY_API_URL=http://localhost:18080 npx playwright test > "../reporting/run-$i-e2e.log" 2>&1)
  echo "$(stamp) Playwright : $(grep -E '^ +[0-9]+ (passed|failed)' "tests/reporting/run-$i-e2e.log" | tr -s ' ' | tr '\n' ' ')"
  bash tests/mbt/run.sh > "tests/reporting/run-$i-mbt.log" 2>&1
  echo "$(stamp) MBT : $(grep -E 'Tests run: [0-9]+, Failures' "tests/reporting/run-$i-mbt.log" | tail -1)"
  bash tests/reporting/report.sh "Exécution répétée $i/$runs ($(date '+%Y-%m-%d %H:%M'))"
  (cd tests/kiwi && PYTHONIOENCODING=utf-8 .venv/Scripts/python push_results.py --only-executed \
     --build "2026-10-19-repetition-$i" --summary "Exécution répétée $i" | head -1)
done
echo "$(stamp) terminé"
