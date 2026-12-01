package com.theraply.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Demo-mode switches. Seeding must be off in production. */
@ConfigurationProperties("theraply.demo")
public record DemoProperties(boolean seedingEnabled) {}
