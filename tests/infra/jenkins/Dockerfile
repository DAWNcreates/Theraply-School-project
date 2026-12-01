# Jenkins for the Theraply pipeline: the build needs JDK 25, and Testcontainers / deployments
# need the Docker CLI talking to the host's daemon (socket mounted by the compose file).
FROM jenkins/jenkins:2.580.1-lts-jdk21

USER root

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \
 && echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin \
 && rm -rf /var/lib/apt/lists/*

# Same Temurin release as the development machine (jdk-25.0.4.1+1).
RUN curl -fsSL "https://api.adoptium.net/v3/binary/version/jdk-25.0.4.1%2B1/linux/x64/jdk/hotspot/normal/eclipse" -o /tmp/jdk.tgz \
 && mkdir -p /opt/jdk-25 \
 && tar -xzf /tmp/jdk.tgz -C /opt/jdk-25 --strip-components=1 \
 && rm /tmp/jdk.tgz \
 && /opt/jdk-25/bin/java -version

USER jenkins

COPY --chown=jenkins:jenkins plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt
COPY --chown=jenkins:jenkins casc.yaml /usr/share/jenkins/ref/casc.yaml
