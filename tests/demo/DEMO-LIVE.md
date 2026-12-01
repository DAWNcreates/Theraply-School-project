# Live demo — run tests in front of the jury

The page **http://localhost:5050/live.html** runs real tests on demand and shows their output as it
happens. Open it from the presentation with the **▶** button in the bottom bar, the **L** key, or the
button on the last slide.

Five tests, five tools, and a bonus manual test. Each card on the page says what the test checks and
what result to expect, and the presenter notes (**N**) tell you what to say.

---

## 0. Before the jury arrives (15 minutes)

1. Start **Docker Desktop** and free memory, as in `DEMO-DAY.md` step 0 (stop the other project).
2. Start the **test stack** and wait until the API is ready:

   ```bash
   TC="docker compose -f tests/infra/docker-compose.test.yml --env-file .env"
   $TC --profile app up -d
   until curl -s localhost:18080/actuator/health/readiness | grep -q UP; do sleep 5; done; echo "API ready"
   docker start kiwi_db kiwi_mailpit kiwi_web        # only for test 6 (Kiwi)
   ```

3. Start the demo server: `node tests/demo/serve.mjs` (Git Bash, repository root).
4. On the live page, the pills **API**, **Front** and **Docker** must be green (**Kiwi** for test 6).
5. **Warm up**: run test 1 once. The first Maven run compiles; afterwards it takes about 15 s.
6. With two screens, click **Notes → Ouvrir dans une fenêtre** and drag that window to your laptop
   screen: it follows the test you select on the projector. With one screen, press **N** to show or
   hide the notes.

---

## 1. The tests

| # | Tool | Level · type | Case | Time | Expected result | Needs |
|---|---|---|---|---|---|---|
| 1 | JUnit 5 + Mockito | Unit · functional · boundary values | TC-UNIT-PAT-005 | ~15 s | 4 passed, BUILD SUCCESS | nothing |
| 2 | REST Assured | Integration/API · change-related · security | TC-API-PAT-033 | ~20 s | 1 passed (confirms the fix of ANO-01) | API |
| 3 | Playwright | System · functional | TC-E2E-ADM-001 | ~15 s | 1 passed, a browser opens on screen | API + front |
| 3b | Playwright | System · functional | TC-E2E-PAT-001 | ~30 s | **fails on purpose**: reproduces ANO-10 | API + front |
| 4 | JMeter | System · non-functional (performance) | 30 users × 30 s | ~45 s | p95 well under 1 s, 0 % errors | API + Docker |
| 5 | OWASP ZAP | System · non-functional (security) | TC-SEC-001 | 1–2 min | 0 high, 2 medium alerts → ANO-13 | front + Docker |
| 6 | Kiwi TCMS (manual) | Acceptance · manual | TC-ACC-PAT-002 | 2–3 min | Failed, linked to ANO-08 | front + Kiwi |

Test 3 has two variants: pick **Admin — réussit** or **Patient — révèle ANO-10** above the checklist.

A failing verdict on 3b and 5 is the point: the tests find real, known defects. The banner says so
("attendu").

---

## 2. Running a test

1. Click a test on the left (or press **1** to **6**).
2. Read the card aloud: *what it checks* and *the expected result*.
3. Click **▶ Lancer le test** (or press **R**). The console fills in live; the timer runs.
4. At the end, a banner gives the verdict in one sentence, and the tile on the left shows ✓ or ✗.
5. Open the report links on the card (Playwright report, JMeter dashboard, ZAP report).

| Key | Action |
|---|---|
| `1`–`6`, `↑` `↓` | choose a test |
| `R` / `Enter` | run the selected test |
| `N` | show or hide the presenter notes |
| `Esc` | hide the notes |

Only one test runs at a time. **■ Arrêter** stops it (Docker containers included). Outputs go to
`tests/demo/live-results/` (not committed); the campaign's own reports are never overwritten.
Tests 2–5 create fictitious accounts (`@example.test`) on the test stack, and ZAP and JMeter target
`localhost` only.

---

## 3. Suggested order (about 10 minutes)

1. **Test 1 — JUnit** (15 s): a quick green start.
2. **Test 3 — Playwright, admin**: the browser drives itself; the most visual one.
3. **Test 2 — REST Assured**: security and the right to erasure, a confirmation test.
4. **Test 4 — JMeter**: start it, and talk about p95 while the summary lines arrive.
5. **Test 5 — ZAP**: start it, then **do test 6 by hand while ZAP runs** (the manual test does not use
   the runner).
6. **Test 3b — Playwright, patient**: finish on a real defect found by a test, then open the video.

What to say for each test is in the notes panel. In short:

- **1** — « Un test unitaire vérifie une règle isolée, le temps figé. Valeurs limites : 11 h 59 / 12 h 00. »
- **2** — « Test lié aux changements : ANO-01 a été corrigée, ce test la rejoue à chaque build. »
- **3** — « Test système : l'application entière, dans un vrai navigateur, comme un utilisateur. »
- **4** — « Non fonctionnel : on mesure la tenue en charge. Le p95 est plus honnête qu'une moyenne. »
- **5** — « Sécurité dynamique, uniquement en local. Les alertes moyennes sont ANO-13. »
- **6** — « La langue et l'ergonomie demandent un humain ; Kiwi trace le verdict comme pour un test automatisé. »

---

## 4. By hand, if the page does not work

Git Bash, repository root:

```bash
export JAVA_HOME="/c/Program Files/Eclipse Adoptium/jdk-25.0.4.101-hotspot"

# 1 — JUnit
./mvnw -B -ntp test -Dtest=BookingPolicyBoundariesTest
# 2 — REST Assured (stack up)
./mvnw -B -ntp -Pcampaign test -Dtest=ConfirmationTest
# 3 / 3b — Playwright (stack up)
cd tests/e2e && THERAPLY_WEB_URL=http://localhost:14200 npx playwright test --grep "TC-E2E-ADM-001" --headed; cd ../..
cd tests/e2e && THERAPLY_WEB_URL=http://localhost:14200 npx playwright test --grep "TC-E2E-PAT-001" --headed; cd ../..
# 4 — JMeter (stack up)
MSYS_NO_PATHCONV=1 docker run --rm --add-host host.docker.internal:host-gateway -v "$(pwd -W)/tests/performance":/perf \
  alpine/jmeter:5.6.3 -n -t /perf/demo-live.jmx -JHOST=host.docker.internal -Jsummariser.interval=5 -l /tmp/r.jtl
# 5 — ZAP (stack up)
mkdir -p tests/demo/live-results/zap && MSYS_NO_PATHCONV=1 docker run --rm --add-host host.docker.internal:host-gateway \
  -v "$(pwd -W)/tests/demo/live-results/zap":/zap/wrk:rw zaproxy/zap-stable:2.16.1 \
  zap-baseline.py -t http://host.docker.internal:14200 -r rapport.html -I
```

---

## 5. If something goes wrong

| Problem | Fix |
|---|---|
| « Test non lancé — prérequis manquant » | The named service is down: start the test stack (step 0.2) or Docker Desktop |
| A pill stays red | API/Front: `$TC --profile app up -d`; Kiwi: `docker start kiwi_db kiwi_mailpit kiwi_web` |
| Test 1 or 2 is slow the first time | Maven compiles once; run test 1 before the jury arrives |
| « un test est déjà en cours » | Wait for it, or click **■ Arrêter** |
| Test 3 opens no browser | The server must run in your Windows session (started from your own terminal) |
| JMeter shows errors | The API may be busy after test 5: wait 30 s and run it again |
| Kiwi shows a certificate warning | Advanced → continue to localhost (self-signed certificate, once) |
| The page itself is broken | Use the commands of section 4 in a terminal |
