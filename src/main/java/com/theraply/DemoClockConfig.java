package com.theraply;

import java.time.Clock;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

/** Replaces the application clock with the demo clock while demo seeding is on (BRIEF §7). */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "theraply.demo.seeding-enabled", havingValue = "true")
class DemoClockConfig {

  @Bean
  @Primary
  DemoClock demoClock() {
    return new DemoClock(Clock.systemUTC());
  }
}
