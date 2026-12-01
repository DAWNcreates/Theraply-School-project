# Matrice de traçabilité — exigences ↔ cas ↔ outils

> Générée par `tests/kiwi/generate_docs.py` depuis `tests/kiwi/cases/*.yaml` et
> `requirements.md`. Le générateur refuse de produire la matrice si une exigence n'a aucun cas.
> Dans Kiwi TCMS, chaque cas porte ses exigences dans le champ « Requirement ».

<!-- BEGIN:MATRICE -->
**97 exigences, 97 couvertes par au moins un cas (100 %)** ; 95 ont au moins un cas automatisé, 2 ne sont couvertes que manuellement. 157 cas au total.

| Exigence | Cas de test | Niveaux | Outils | Couverture |
|---|---|---|---|---|
| REQ-PAT-01 | TC-API-PAT-001, TC-API-PAT-002, TC-E2E-PAT-001, TC-ACC-PAT-001, TC-ACC-PAT-002 | Acceptation, Intégration / API, Système | Kiwi TCMS (manuel), Playwright, REST Assured | Automatisé + Manuel |
| REQ-PAT-02 | TC-API-PAT-003 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-03 | TC-UNIT-PAT-009, TC-API-PAT-004, TC-API-PAT-005 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-PAT-04 | TC-API-PAT-006 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-05 | TC-API-PAT-007 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-06 | TC-API-PAT-008 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-07 | TC-API-PAT-009, TC-ACC-NF-001 | Acceptation, Intégration / API | Playwright, REST Assured | Automatisé |
| REQ-PAT-08 | TC-API-PAT-010, TC-E2E-PAT-001, TC-ACC-PAT-001, TC-ACC-PAT-003 | Acceptation, Intégration / API, Système | Kiwi TCMS (manuel), Playwright, REST Assured | Automatisé + Manuel |
| REQ-PAT-09 | TC-API-PAT-011 | Intégration / API | REST Assured + JDBC | Automatisé |
| REQ-PAT-10 | TC-API-PAT-012 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-11 | TC-UNIT-PAT-008, TC-API-PAT-013, TC-API-PAT-014, TC-E2E-PAT-001 | Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured | Automatisé |
| REQ-PAT-12 | TC-UNIT-PAT-010, TC-API-PAT-015 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-PAT-13 | TC-UNIT-PAT-001, TC-UNIT-PAT-002, TC-UNIT-PAT-003 | Unitaire | JUnit 5 | Automatisé |
| REQ-PAT-14 | TC-UNIT-PAT-005, TC-API-PAT-016, TC-API-PAT-017, TC-E2E-PAT-001, TC-MBT-001, TC-ACC-PAT-001 | Acceptation, Intégration / API, Système, Unitaire | GraphWalker + REST Assured, JUnit 5 + Mockito, Playwright, REST Assured | Automatisé |
| REQ-PAT-15 | TC-UNIT-PAT-004, TC-UNIT-PAT-005, TC-API-PAT-018, TC-MBT-001, TC-MBT-002 | Intégration / API, Système, Unitaire | GraphWalker + REST Assured, JUnit 5, JUnit 5 + Mockito, REST Assured | Automatisé |
| REQ-PAT-16 | TC-UNIT-PAT-006 | Unitaire | JUnit 5 | Automatisé |
| REQ-PAT-17 | TC-UNIT-PAT-007, TC-API-PAT-019 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-PAT-18 | TC-API-PAT-020, TC-API-PAT-021, TC-E2E-PAT-004 | Intégration / API, Système | Playwright (deux contextes), REST Assured | Automatisé |
| REQ-PAT-19 | TC-API-PAT-022 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-20 | TC-INT-PAT-001, TC-E2E-PAT-004 | Intégration / API, Système | JUnit 5 (client STOMP), Playwright (deux contextes) | Automatisé |
| REQ-PAT-21 | TC-UNIT-THE-001, TC-API-PAT-023, TC-E2E-PAT-002, TC-ACC-PAT-001 | Acceptation, Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured | Automatisé |
| REQ-PAT-22 | TC-API-PAT-024, TC-API-PAT-025, TC-E2E-PAT-002, TC-ACC-PAT-001 | Acceptation, Intégration / API, Système | Playwright, REST Assured, REST Assured + JDBC | Automatisé |
| REQ-PAT-23 | TC-API-PAT-026, TC-E2E-PAT-002 | Intégration / API, Système | Playwright, REST Assured | Automatisé |
| REQ-PAT-24 | TC-API-PAT-027 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-25 | TC-API-PAT-028, TC-E2E-PAT-003, TC-ACC-PAT-001 | Acceptation, Intégration / API, Système | Playwright, REST Assured + JDBC | Automatisé |
| REQ-PAT-26 | TC-API-PAT-029 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-27 | TC-API-PAT-030 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-28 | TC-API-PAT-031 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-29 | TC-UNIT-PAT-011, TC-API-PAT-032 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-PAT-30 | TC-API-PAT-033, TC-ACC-NF-002, TC-ACC-NF-004 | Acceptation, Intégration / API | Playwright + REST Assured, REST Assured | Automatisé |
| REQ-PAT-31 | TC-API-PAT-034 | Intégration / API | REST Assured | Automatisé |
| REQ-PAT-32 | TC-API-PAT-035 | Intégration / API | REST Assured | Automatisé |
| REQ-THE-01 | TC-API-THE-001 | Intégration / API | REST Assured | Automatisé |
| REQ-THE-02 | TC-UNIT-PAT-009, TC-API-THE-002, TC-E2E-ADM-001 | Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured | Automatisé |
| REQ-THE-03 | TC-UNIT-PAT-003, TC-API-THE-003, TC-E2E-THE-001 | Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured | Automatisé |
| REQ-THE-04 | TC-UNIT-PAT-004, TC-API-THE-003, TC-API-THE-004, TC-MBT-001 | Intégration / API, Système, Unitaire | GraphWalker + REST Assured, JUnit 5, REST Assured | Automatisé |
| REQ-THE-05 | TC-API-THE-005, TC-ACC-NF-003 | Acceptation, Intégration / API | Playwright + REST Assured, REST Assured | Automatisé |
| REQ-THE-06 | TC-UNIT-THE-002, TC-API-THE-008 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-THE-07 | TC-API-PAT-025, TC-API-THE-005, TC-E2E-THE-001, TC-ACC-THE-001 | Acceptation, Intégration / API, Système | Kiwi TCMS (manuel), Playwright, REST Assured | Automatisé + Manuel |
| REQ-THE-08 | TC-API-THE-006, TC-E2E-THE-001, TC-ACC-THE-001, TC-ACC-NF-006 | Acceptation, Intégration / API, Système | Kiwi TCMS (manuel), Playwright, Playwright + REST Assured, REST Assured | Automatisé + Manuel |
| REQ-THE-09 | TC-UNIT-THE-001, TC-API-THE-007, TC-E2E-THE-002 | Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured + JDBC | Automatisé |
| REQ-THE-10 | TC-API-PAT-027, TC-API-PAT-028, TC-ACC-PAT-001 | Acceptation, Intégration / API | Playwright, REST Assured, REST Assured + JDBC | Automatisé |
| REQ-THE-11 | TC-API-PAT-013, TC-API-PAT-021, TC-API-THE-006 | Intégration / API | REST Assured | Automatisé |
| REQ-THE-12 | TC-API-PAT-020 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-MATCH-01 | TC-UNIT-IA-001, TC-API-IA-002 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-IA-MATCH-02 | TC-UNIT-IA-002, TC-API-IA-001, TC-E2E-PAT-001, TC-ACC-IA-003 | Acceptation, Intégration / API, Système, Unitaire | JUnit 5, Kiwi TCMS (manuel), Playwright, REST Assured | Automatisé + Manuel |
| REQ-IA-MATCH-03 | TC-UNIT-IA-002, TC-API-IA-001 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-IA-MATCH-04 | TC-API-IA-003 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-RAG-01 | TC-API-IA-004, TC-ACC-NF-001 | Acceptation, Intégration / API | Playwright, REST Assured | Automatisé |
| REQ-IA-RAG-02 | TC-API-IA-005 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-RAG-03 | TC-API-IA-006, TC-ACC-NF-006 | Acceptation, Intégration / API | Playwright + REST Assured, REST Assured + JDBC | Automatisé |
| REQ-IA-RAG-04 | TC-API-PAT-009, TC-API-IA-007 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-RAG-05 | TC-UNIT-IA-003, TC-API-IA-008, TC-E2E-PAT-003, TC-ACC-PAT-001 | Acceptation, Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured | Automatisé |
| REQ-IA-RAG-06 | TC-API-IA-009 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-RAG-07 | TC-API-IA-010 | Intégration / API | REST Assured + JDBC | Automatisé |
| REQ-IA-RAG-08 | TC-API-IA-011 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-JOURNAL-01 | TC-API-IA-012, TC-ACC-NF-001 | Acceptation, Intégration / API | Playwright, REST Assured | Automatisé |
| REQ-IA-JOURNAL-02 | TC-UNIT-IA-004, TC-API-IA-012, TC-API-IA-013, TC-INT-IA-002 | Intégration / API, Unitaire | JUnit 5, JUnit 5 + REST Assured, REST Assured | Automatisé |
| REQ-IA-JOURNAL-03 | TC-API-IA-014 | Intégration / API | REST Assured + JDBC | Automatisé |
| REQ-IA-JOURNAL-04 | TC-API-IA-015 | Intégration / API | REST Assured + JDBC | Automatisé |
| REQ-IA-SAFE-01 | TC-UNIT-IA-005, TC-API-IA-020, TC-INT-IA-002 | Intégration / API, Unitaire | JUnit 5, JUnit 5 + REST Assured, REST Assured | Automatisé |
| REQ-IA-SAFE-02 | TC-API-IA-016, TC-API-IA-017 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-SAFE-03 | TC-API-IA-016, TC-API-IA-017, TC-E2E-ADM-003 | Intégration / API, Système | Playwright, REST Assured | Automatisé |
| REQ-IA-SAFE-04 | TC-API-IA-018, TC-ACC-NF-008 | Acceptation, Intégration / API | Playwright, REST Assured | Automatisé |
| REQ-IA-SAFE-05 | TC-API-IA-019 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-SAFE-06 | TC-API-IA-020 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-RECO-01 | TC-API-IA-021 | Intégration / API | REST Assured | Automatisé |
| REQ-IA-OPS-01 | TC-API-IA-022, TC-PERF-005 | Intégration / API, Système | JMeter, REST Assured | Automatisé |
| REQ-IA-OPS-02 | TC-INT-IA-001 | Intégration / API | REST Assured + docker logs | Automatisé |
| REQ-IA-OPS-03 | TC-ACC-IA-001, TC-ACC-IA-002 | Acceptation | Kiwi TCMS (manuel) | Manuel |
| REQ-ADM-01 | TC-API-ADM-001, TC-E2E-ADM-002 | Intégration / API, Système | Playwright, REST Assured | Automatisé |
| REQ-ADM-02 | TC-UNIT-ADM-002, TC-API-THE-002, TC-API-ADM-002, TC-E2E-ADM-001 | Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured | Automatisé |
| REQ-ADM-03 | TC-API-ADM-003 | Intégration / API | REST Assured | Automatisé |
| REQ-ADM-04 | TC-API-ADM-004 | Intégration / API | REST Assured | Automatisé |
| REQ-ADM-05 | TC-API-ADM-005, TC-ACC-NF-003 | Acceptation, Intégration / API | Playwright + REST Assured, REST Assured | Automatisé |
| REQ-ADM-06 | TC-UNIT-ADM-003, TC-API-ADM-006, TC-E2E-ADM-003 | Intégration / API, Système, Unitaire | JUnit 5, Playwright, REST Assured | Automatisé |
| REQ-ADM-07 | TC-API-ADM-007 | Intégration / API | REST Assured | Automatisé |
| REQ-ADM-08 | TC-API-ADM-011 | Intégration / API | REST Assured | Automatisé |
| REQ-ADM-09 | TC-UNIT-ADM-001, TC-API-ADM-008 | Intégration / API, Unitaire | JUnit 5, REST Assured | Automatisé |
| REQ-ADM-10 | TC-API-ADM-009 | Intégration / API | REST Assured | Automatisé |
| REQ-ADM-11 | TC-API-ADM-010 | Intégration / API | REST Assured | Automatisé |
| REQ-NF-01 | TC-API-NF-001, TC-API-NF-002, TC-API-NF-005, TC-SEC-002, TC-ACC-NF-003 | Acceptation, Intégration / API, Système | JUnit 5 (MockMvc), OWASP ZAP (zap-api-scan), Playwright + REST Assured, REST Assured, REST Assured (validateur OpenAPI) | Automatisé |
| REQ-NF-02 | TC-UNIT-NF-001, TC-API-PAT-011, TC-API-PAT-024 | Intégration / API, Unitaire | JUnit 5, REST Assured + JDBC | Automatisé |
| REQ-NF-03 | TC-INT-NF-001, TC-ACC-NF-004 | Acceptation, Intégration / API | JUnit 5 + JDBC, REST Assured | Automatisé |
| REQ-NF-04 | TC-UNIT-NF-003, TC-API-PAT-031, TC-INT-IA-001, TC-API-NF-003, TC-SEC-003, TC-ACC-NF-005 | Acceptation, Intégration / API, Système, Unitaire | JUnit 5, Kiwi TCMS (manuel), REST Assured, REST Assured + docker logs, Script (docker logs + grep) | Automatisé + Manuel |
| REQ-NF-05 | TC-UNIT-NF-002, TC-API-PAT-004, TC-API-NF-004, TC-SEC-001 | Intégration / API, Système, Unitaire | JUnit 5, OWASP ZAP (zap-baseline), REST Assured | Automatisé |
| REQ-NF-06 | TC-UNIT-NF-005, TC-API-PAT-002, TC-API-NF-003, TC-API-NF-005, TC-ACC-PAT-002 | Acceptation, Intégration / API, Unitaire | JUnit 5, Kiwi TCMS (manuel), REST Assured, REST Assured (validateur OpenAPI) | Automatisé + Manuel |
| REQ-NF-07 | TC-INT-IA-003, TC-ACC-NF-007, TC-ACC-NF-009, TC-ACC-NF-010 | Acceptation, Intégration / API | JUnit 5 (Spring Boot + Testcontainers), Kiwi TCMS (manuel), Script (docker compose + curl) | Automatisé + Manuel |
| REQ-NF-08 | TC-PERF-001, TC-PERF-002, TC-PERF-003, TC-PERF-004, TC-PERF-005 | Système | JMeter | Automatisé |
| REQ-NF-09 | TC-API-IA-003, TC-API-IA-018, TC-INT-IA-003, TC-ACC-NF-008 | Acceptation, Intégration / API | JUnit 5 (Spring Boot + Testcontainers), Playwright, REST Assured | Automatisé |
| REQ-NF-10 | TC-UNIT-NF-004, TC-INT-NF-002 | Intégration / API, Unitaire | JUnit 5, JUnit 5 (Spring Boot) | Automatisé |
| REQ-NF-11 | TC-API-PAT-014, TC-API-PAT-017, TC-MBT-002, TC-PERF-003 | Intégration / API, Système | GraphWalker + REST Assured, JMeter, REST Assured | Automatisé |
| REQ-NF-12 | TC-SEC-001, TC-SEC-002 | Système | OWASP ZAP (zap-api-scan), OWASP ZAP (zap-baseline) | Automatisé |
| REQ-NF-13 | TC-QUAL-001, TC-QUAL-002 | Système | SonarQube Community, SonarQube Community + JaCoCo | Automatisé |
| REQ-NF-14 | TC-UNIT-NF-006 | Unitaire | JUnit 5 (Spring Modulith, ArchUnit) | Automatisé |
| REQ-NF-15 | TC-ACC-PAT-003, TC-ACC-NF-011, TC-ACC-NF-012, TC-ACC-NF-013 | Acceptation | Kiwi TCMS (manuel) | Manuel |
| REQ-NF-16 | TC-UNIT-NF-007, TC-API-NF-006 | Intégration / API, Unitaire | JUnit 5, JUnit 5 (MockMvc) | Automatisé |
<!-- END:MATRICE -->
