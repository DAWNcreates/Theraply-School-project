# Demo day — start everything

All commands run in **Git Bash** from the repository root (`C:\Users\Lrnovo\Desktop\Theraply`).
Passwords are in `.env` (`KIWI_*`, `JENKINS_ADMIN_PASSWORD`, `SONAR_ADMIN_PASSWORD`).

Allow **10 minutes** and do it before the jury arrives.

---

## 0. Before you start

1. Start **Docker Desktop** and wait until it says *Engine running*.
2. **Free memory.** Docker has only 6.7 GB, and the full demo uses about 4.5 GB. Stop the other
   project while you present:

   ```bash
   docker stop $(docker ps -q --filter "name=smarttender")
   ```

3. Make sure **Ollama** is running (the tray icon), because the app's embeddings use it:

   ```bash
   curl -s localhost:11434/api/tags | head -c 80      # must print {"models":[...
   ```

---

## 1. Start the services (in this order)

```bash
TC="docker compose -f tests/infra/docker-compose.test.yml --env-file .env"

# Kiwi TCMS (test management)
docker start kiwi_db kiwi_mailpit kiwi_web

# Theraply test stack: API, web app, database (real AI)
$TC --profile app up -d

# Jenkins (CI)
$TC --profile ci up -d

# SonarQube (code quality) — about 1 minute to be ready
$TC --profile quality up -d
```

If a command says **`network ... not found`** (this happens after Docker Desktop restarts), add
`--force-recreate`, for example `$TC --profile quality up -d --force-recreate`. No data is lost.

---

## 2. Wait until everything is ready

```bash
until curl -s localhost:18080/actuator/health/readiness | grep -q UP; do sleep 5; done; echo "API ready"
until curl -s localhost:9002/api/system/status | grep -q '"UP"'; do sleep 5; done; echo "SonarQube ready"
until curl -s -o /dev/null -w '%{http_code}' localhost:8090/login | grep -q 200; do sleep 5; done; echo "Jenkins ready"
until curl -sk -o /dev/null -w '%{http_code}' https://localhost:8444/ | grep -qE '200|302'; do sleep 5; done; echo "Kiwi ready"
```

---

## 3. Start the demo page

```bash
node tests/demo/serve.mjs          # or double-click tests/demo/lancer-demo.cmd
```

It opens the presentation at **http://localhost:5050**. Open **http://localhost:5050/status**: every
service must be `true` (api, front, kiwi, jenkins, sonar, ollama). The demo also serves the Allure,
Playwright, JMeter, ZAP and JaCoCo reports, so there is nothing else to start for them.

Leave this terminal open; closing it stops the demo page.

---

## 4. Open these tabs in advance

Logging in during the demo wastes time. Open each tab once beforehand and log in:

| Tool | URL | Login |
|---|---|---|
| Demo page | http://localhost:5050 | — |
| Kiwi TCMS | https://localhost:8444/plan/1/ | `KIWI_USERNAME` / `KIWI_PASSWORD` (accept the certificate warning once) |
| Kiwi — reference run | https://localhost:8444/runs/27/ | |
| Kiwi — trends | https://localhost:8444/telemetry/testing/execution/trends/ | choose product *Theraply*, plan *Niveau 2*, type `Campagne` in *Test exécuté* |
| Allure report | http://localhost:5050/allure/ | — |
| Jenkins | http://localhost:8090/job/theraply/ | `admin` / `JENKINS_ADMIN_PASSWORD` |
| SonarQube — back-end | http://localhost:9002/dashboard?id=theraply-backend | `admin` / `SONAR_ADMIN_PASSWORD` |
| SonarQube — front-end | http://localhost:9002/dashboard?id=theraply-frontend | |
| Theraply app | http://localhost:14200 | demo accounts, or create one |
| API (Swagger) | http://localhost:18080/swagger-ui/index.html | — |

---

## 5. Presentation keys

| Key | Action |
|---|---|
| `→` / `Space` / `Enter` / clicker | next slide |
| `←` | previous slide |
| `M` | table of contents: jump to any slide |
| `L` | open the live demo page |
| `F` | full screen |
| `Home` / `End` | first / last slide |
| `Esc` | close a card, a zoomed screenshot or the contents |

Slide 3 (phases): click a phase for its deliverables; `←` `→` move between phases, `Esc` closes. Slide 11:
click a capture to open it with its annotations; `←` `→` move between captures, `Esc` closes.

---

## 6. Optional: run something live

The live demo page runs five tests in front of the jury: see **[DEMO-LIVE.md](DEMO-LIVE.md)**.
The commands below are the older, terminal-only options.

```bash
# Jenkins build with the SonarQube quality gate (~5 min). It can also be started from the
# Jenkins page: "Lancer un build avec des paramètres" → SUITE = quality.
# Stop the test stack first ($TC --profile app stop): Jenkins + SonarQube + the app do not fit together.

# Quick smoke tests against the running app (~20 s)
export JAVA_HOME="/c/Program Files/Eclipse Adoptium/jdk-25.0.4.101-hotspot"
./mvnw -B -ntp -Pcampaign test -Dtest=DeployedSmokeTest

# A browser test, visible on screen (~10 s)
cd tests/e2e && THERAPLY_WEB_URL=http://localhost:14200 npx playwright test --grep "TC-E2E-ADM-001" --headed; cd ../..
```

---

## 7. If something goes wrong

| Problem | Fix |
|---|---|
| A pill is grey on the demo page | That service is not running: re-run its line in step 1 |
| `network ... not found` | add `--force-recreate` to the `up -d` command |
| Docker stops responding (commands hang) | `docker desktop restart`, then step 1 again |
| Kiwi shows a certificate warning | Advanced → continue to localhost (self-signed certificate) |
| An Allure link shows "Introuvable" | regenerate the report: `bash tests/reporting/report.sh` |
| AI answers are refused | check the `THERAPLY_OLLAMA_API_KEY` in `.env`, then `$TC --profile app up -d app` |

---

## 8. After the demo

```bash
# stop the demo page: Ctrl+C in its terminal, then:
$TC --profile app --profile ci --profile quality stop
docker stop kiwi_web kiwi_db kiwi_mailpit
docker start $(docker ps -aq --filter "name=smarttender")     # bring your other project back
```
