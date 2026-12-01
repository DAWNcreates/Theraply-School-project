#!/usr/bin/env bash
# Creates (or updates) the Jenkins pipeline job and its two credentials through the REST API.
# Secrets come from the repository's .env and are never baked into the image or the job.
#   tests/infra/jenkins/setup-job.sh
set -euo pipefail
cd "$(dirname "$0")/../../.."
jenkins="http://localhost:8090"
password="$(grep '^JENKINS_ADMIN_PASSWORD=' .env | cut -d= -f2- | tr -d '\r')"
sonar="$(grep '^SONAR_TOKEN=' .env | cut -d= -f2- | tr -d '\r')"
cookies="$(mktemp)"
trap 'rm -f "$cookies"' EXIT
auth=(-s -u "admin:$password" -b "$cookies" -c "$cookies")
crumb="$(curl "${auth[@]}" "$jenkins/crumbIssuer/api/json" |
  node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);process.stdout.write(j.crumbRequestField+':'+j.crumb)})")"

credential() {
  curl "${auth[@]}" -H "$crumb" -o /dev/null -w "credential $1: %{http_code}\n" \
    -X POST "$jenkins/credentials/store/system/domain/_/createCredentials" "${@:2}"
}

# The .env file (Ollama key, Kiwi password…) as a secret file; the Sonar token as a secret text.
credential theraply-env -F 'json={"": "0", "credentials": {"scope": "GLOBAL", "id": "theraply-env",
  "description": ".env of the test campaign", "file": "file0",
  "stapler-class": "org.jenkinsci.plugins.plaincredentials.impl.FileCredentialsImpl",
  "$class": "org.jenkinsci.plugins.plaincredentials.impl.FileCredentialsImpl"}}' -F "file0=@.env"
credential sonar-token --data-urlencode "json={\"\": \"0\", \"credentials\": {\"scope\": \"GLOBAL\",
  \"id\": \"sonar-token\", \"secret\": \"$sonar\", \"description\": \"SonarQube analysis token\",
  \"\$class\": \"org.jenkinsci.plugins.plaincredentials.impl.StringCredentialsImpl\"}}"

job_xml='<?xml version="1.1" encoding="UTF-8"?>
<flow-definition plugin="workflow-job">
  <description>Theraply - test campaign (repository Jenkinsfile)</description>
  <keepDependencies>false</keepDependencies>
  <properties>
    <hudson.model.ParametersDefinitionProperty>
      <parameterDefinitions>
        <hudson.model.ChoiceParameterDefinition>
          <name>SUITE</name>
          <description>Which suite to run</description>
          <choices class="java.util.Arrays$ArrayList"><a class="string-array">
            <string>regression</string><string>smoke</string><string>nightly</string><string>quality</string>
          </a></choices>
        </hudson.model.ChoiceParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>SONAR</name><description>Analyse with SonarQube (profile quality must be up)</description><defaultValue>false</defaultValue>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>KIWI</name><description>Push the results to Kiwi TCMS as a TestRun</description><defaultValue>true</defaultValue>
        </hudson.model.BooleanParameterDefinition>
      </parameterDefinitions>
    </hudson.model.ParametersDefinitionProperty>
  </properties>
  <definition class="org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition" plugin="workflow-cps">
    <scm class="hudson.plugins.git.GitSCM" plugin="git">
      <configVersion>2</configVersion>
      <userRemoteConfigs><hudson.plugins.git.UserRemoteConfig><url>file:///repo</url></hudson.plugins.git.UserRemoteConfig></userRemoteConfigs>
      <branches><hudson.plugins.git.BranchSpec><name>*/test/campaign</name></hudson.plugins.git.BranchSpec></branches>
    </scm>
    <scriptPath>Jenkinsfile</scriptPath>
    <lightweight>false</lightweight>
  </definition>
</flow-definition>'

if curl "${auth[@]}" -o /dev/null -w "%{http_code}" "$jenkins/job/theraply/api/json" | grep -q 200; then
  curl "${auth[@]}" -H "$crumb" -H "Content-Type: application/xml" -o /dev/null -w "job updated: %{http_code}\n" \
    -X POST "$jenkins/job/theraply/config.xml" --data-binary "$job_xml"
else
  curl "${auth[@]}" -H "$crumb" -H "Content-Type: application/xml" -o /dev/null -w "job created: %{http_code}\n" \
    -X POST "$jenkins/createItem?name=theraply" --data-binary "$job_xml"
fi
