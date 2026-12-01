// Theraply — test campaign pipeline (docs/strategie-de-test/TEST_STRATEGY.md §7).
// Runs on the local Jenkins of tests/infra (profile ci). Suites:
//   smoke       fast checks, every commit
//   regression  everything automated except load and security (default)
//   nightly     regression + JMeter + OWASP ZAP
//   quality     build, smoke unit tests and SonarQube with its quality gate (no deployment)
pipeline {
  agent any

  parameters {
    choice(name: 'SUITE', choices: ['regression', 'smoke', 'nightly', 'quality'], description: 'Which suite to run')
    booleanParam(name: 'SONAR', defaultValue: false, description: 'Analyse with SonarQube (profile quality must be up)')
    booleanParam(name: 'KIWI', defaultValue: true, description: 'Push the results to Kiwi TCMS as a TestRun')
  }

  options {
    timeout(time: 3, unit: 'HOURS')
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  environment {
    JAVA_HOME = '/opt/jdk-25'
    PATH = "/opt/jdk-25/bin:${env.PATH}"
    // Testcontainers runs next to Jenkins on the host's Docker daemon.
    TESTCONTAINERS_HOST_OVERRIDE = 'host.docker.internal'
    API_URL = 'http://host.docker.internal:18080'
    WEB_URL = 'http://host.docker.internal:14200'
    BUILD_LABEL = "jenkins-${env.BUILD_NUMBER}"
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
        sh 'git log -1 --format="%h %s"'
      }
    }

    stage('Build') {
      steps {
        // The workspace is reused between builds: stale reports would be pushed to Kiwi again.
        sh 'rm -rf tests/e2e/rapports tests/mbt/target allure-results'
        sh './mvnw -B -ntp -DskipTests -Pci clean package'
      }
    }

    stage('Unit and integration tests + coverage') {
      when { expression { !['smoke', 'quality'].contains(params.SUITE) } }
      steps {
        // A failing test marks the build UNSTABLE (junit step) instead of stopping the later stages.
        sh './mvnw -B -ntp -Pci verify -Dmaven.test.failure.ignore=true'
      }
      post {
        always {
          junit testResults: 'target/surefire-reports/TEST-*.xml', allowEmptyResults: true
        }
      }
    }

    stage('Smoke unit tests') {
      when { expression { ['smoke', 'quality'].contains(params.SUITE) } }
      steps {
        sh './mvnw -B -ntp -Pci test -Dmaven.test.failure.ignore=true -Dtest="ModularityTests,EndpointRuleCoverageTest,AppointmentStatusTransitionTest,BookingPolicyBoundariesTest,DemoClockTest,RealAiAdaptersStartupTest"'
      }
      post {
        always { junit testResults: 'target/surefire-reports/TEST-*.xml', allowEmptyResults: true }
      }
    }

    stage('SonarQube + quality gate') {
      when { expression { params.SONAR || params.SUITE == 'quality' } }
      steps {
        withCredentials([string(credentialsId: 'sonar-token', variable: 'SONAR_TOKEN')]) {
          // Its own project: a smoke build covers far less code than the full suite and must not
          // overwrite the reference analysis (theraply-backend, from ./mvnw -Pci verify).
          sh '''./mvnw -B -ntp jacoco:report org.sonarsource.scanner.maven:sonar-maven-plugin:5.8.0.7211:sonar \
                 -Dsonar.host.url=http://host.docker.internal:9002 -Dsonar.token="$SONAR_TOKEN" \
                 -Dsonar.projectKey=theraply-backend-ci -Dsonar.projectName="Theraply backend (CI Jenkins)" \
                 -Dsonar.coverage.jacoco.xmlReportPaths=target/site/jacoco/jacoco.xml \
                 -Dsonar.qualitygate.wait=true'''
        }
      }
    }

    stage('Deploy the test stack') {
      when { expression { params.SUITE != 'quality' } }
      steps {
        withCredentials([file(credentialsId: 'theraply-env', variable: 'ENV_FILE')]) {
          sh '''docker compose -f tests/infra/docker-compose.test.yml --env-file "$ENV_FILE" --profile app up -d --build
                for i in $(seq 1 60); do
                  curl -s -m 5 "$API_URL/actuator/health/readiness" | grep -q '"UP"' && exit 0; sleep 5
                done
                echo "API not ready" >&2; exit 1'''
        }
      }
    }

    stage('API and real-AI tests (deployed)') {
      when { expression { params.SUITE != 'quality' } }
      steps {
        sh '''./mvnw -B -ntp -Pci,campaign test -Dmaven.test.failure.ignore=true -Dtheraply.baseUrl="$API_URL" \
               -Dtheraply.dbUrl=jdbc:postgresql://host.docker.internal:15433/theraply \
               -Dsurefire.failIfNoSpecifiedTests=false \
               $( [ "$SUITE" = smoke ] && echo '-Dcampaign.groups=deployed&smoke' )'''
      }
      post {
        always { junit testResults: 'target/surefire-reports/TEST-com.theraply.campaign.*.xml', allowEmptyResults: true }
      }
    }

    stage('End-to-end (Playwright)') {
      when {
        beforeAgent true
        expression { params.SUITE != 'quality' }
      }
      agent {
        docker {
          image 'mcr.microsoft.com/playwright:v1.63.0-noble'
          args '--add-host host.docker.internal:host-gateway'
          reuseNode true
        }
      }
      steps {
        dir('tests/e2e') {
          sh 'npm ci --no-audit --no-fund'
          sh '''THERAPLY_WEB_URL="$WEB_URL" THERAPLY_API_URL="$API_URL" CI=1 \
                npx playwright test $( [ "$SUITE" = smoke ] && echo '--grep @smoke' ) || true'''
        }
      }
      post {
        always {
          junit testResults: 'tests/e2e/rapports/junit.xml', allowEmptyResults: true
          archiveArtifacts artifacts: 'tests/e2e/rapports/**', allowEmptyArchive: true
        }
      }
    }

    stage('Model-based tests (GraphWalker)') {
      when { expression { !['smoke', 'quality'].contains(params.SUITE) } }
      steps {
        // GraphWalker 4.3.3 cannot run on Java 22+: the model runs in a JDK 21 Maven container.
        sh 'tests/mbt/run.sh "$API_URL"'
      }
      post {
        always { junit testResults: 'tests/mbt/target/surefire-reports/TEST-*.xml', allowEmptyResults: true }
      }
    }

    stage('Load (JMeter)') {
      when { expression { params.SUITE == 'nightly' } }
      steps {
        sh '''node tests/performance/prepare.mjs "$API_URL"
              for plan in login matching booking dashboard rag; do THERAPLY_PORT=18080 tests/performance/run.sh $plan; done'''
      }
      post {
        always { archiveArtifacts artifacts: 'tests/performance/resultats/**', allowEmptyArchive: true }
      }
    }

    stage('Security (OWASP ZAP, local stack only)') {
      when { expression { params.SUITE == 'nightly' } }
      steps {
        sh 'for mode in baseline api-patient api-admin; do tests/security/zap.sh $mode; done'
      }
      post {
        always { archiveArtifacts artifacts: 'tests/security/reports/**', allowEmptyArchive: true }
      }
    }
  }

  post {
    always {
      // One Allure report across JUnit, the deployed tests, GraphWalker and Playwright.
      // allure-maven downloads its own Allure command line, so no Jenkins tool needs configuring.
      sh '''mkdir -p target/allure-results
            cp -r tests/mbt/target/allure-results/. target/allure-results/ 2>/dev/null || true
            cp -r tests/e2e/rapports/allure-results/. target/allure-results/ 2>/dev/null || true
            ./mvnw -B -ntp -q allure:report || true'''
      publishHTML target: [reportName: 'Allure', reportDir: 'target/site/allure-maven-plugin',
                           reportFiles: 'index.html', keepAll: true, allowMissing: true, alwaysLinkToLastBuild: true]
      script {
        // Nothing to report when the build stopped before any test ran.
        if (params.KIWI && fileExists('target/surefire-reports')) {
          withCredentials([file(credentialsId: 'theraply-env', variable: 'ENV_FILE')]) {
            sh '''cp "$ENV_FILE" .env
                  docker run --rm --add-host host.docker.internal:host-gateway --volumes-from "$HOSTNAME" -w "$WORKSPACE/tests/kiwi" \
                    -e KIWI_URL_OVERRIDE=https://host.docker.internal:8444/xml-rpc/ python:3.12.7-slim sh -c \
                    "pip install -q tcms-api pyyaml && python push_results.py $( [ $SUITE = smoke ] || [ $SUITE = quality ] && echo --only-executed ) --build $BUILD_LABEL --summary 'Jenkins #$BUILD_NUMBER ($SUITE)'"
                  rm -f .env'''
          }
        }
      }
      archiveArtifacts artifacts: 'target/site/jacoco/**, tests/docs/**', allowEmptyArchive: true
    }
  }
}
