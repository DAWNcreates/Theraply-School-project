package com.theraply.audit.infra;

import com.theraply.shared.config.ProductionCheck;
import java.util.List;
import org.springframework.stereotype.Component;

/** Production must supply its own IP-hash salt. */
@Component
class AuditProductionCheck implements ProductionCheck {

  private final AuditProperties properties;

  AuditProductionCheck(AuditProperties properties) {
    this.properties = properties;
  }

  @Override
  public List<String> violations() {
    return properties.usesDevSalt()
        ? List.of("theraply.audit.ip-hash-salt is not set (development salt in use)")
        : List.of();
  }
}
