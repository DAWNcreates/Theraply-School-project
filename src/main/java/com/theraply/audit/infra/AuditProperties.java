package com.theraply.audit.infra;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param ipHashSalt secret salt for hashing client IPs; raw IPs are never stored
 */
@ConfigurationProperties("theraply.audit")
public record AuditProperties(String ipHashSalt) {

  static final String DEV_SALT = "dev-only-ip-salt";

  public AuditProperties {
    ipHashSalt = ipHashSalt == null || ipHashSalt.isBlank() ? DEV_SALT : ipHashSalt;
  }

  boolean usesDevSalt() {
    return DEV_SALT.equals(ipHashSalt);
  }

  /** Never print the salt. */
  @Override
  public String toString() {
    return "AuditProperties[ipHashSalt=****]";
  }
}
