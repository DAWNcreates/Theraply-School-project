package com.theraply.identity.domain;

/** Delivers a one-time code out of band (SMS). The demo adapter writes to the dev outbox. */
public interface OtpSender {

  void send(String destination, String code, java.util.Locale locale);
}
