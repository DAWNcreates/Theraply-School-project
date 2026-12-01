package com.theraply.safety.application;

import com.theraply.identity.IdentityApi;
import com.theraply.identity.UserAccount;
import com.theraply.messaging.MessageSent;
import com.theraply.messaging.MessageType;
import com.theraply.messaging.MessagingApi;
import com.theraply.safety.SafetyInput;
import com.theraply.safety.SafetyService;
import com.theraply.safety.SafetySource;
import com.theraply.shared.security.Role;
import com.theraply.wellbeing.JournalEntryWritten;
import com.theraply.wellbeing.WellbeingApi;
import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;

/**
 * Assesses human-to-human text after the fact (section 6.4): patient messages and journal entries.
 *
 * <p>These listeners run after the message or entry has committed, so nothing they do — including
 * throwing — can stop a patient writing to their therapist or in their journal (N13). A failure is
 * logged and swallowed rather than retried forever by the event publication log.
 *
 * <p>Only what a patient writes is assessed. A therapist's messages are not run through the
 * pipeline: its levels describe a patient's risk, and scoring a clinician's words against them
 * would produce incidents about the wrong person.
 */
@Component
class SafetyHooks {

  private static final Logger log = LoggerFactory.getLogger(SafetyHooks.class);

  private final SafetyService safety;
  private final MessagingApi messaging;
  private final WellbeingApi wellbeing;
  private final IdentityApi identity;

  SafetyHooks(
      SafetyService safety, MessagingApi messaging, WellbeingApi wellbeing, IdentityApi identity) {
    this.safety = safety;
    this.messaging = messaging;
    this.wellbeing = wellbeing;
    this.identity = identity;
  }

  @ApplicationModuleListener
  void onMessageSent(MessageSent event) {
    if (event.type() != MessageType.TEXT || !isPatient(event.senderId())) {
      return;
    }
    try {
      messaging
          .messageContent(event.messageId())
          .ifPresent(
              content ->
                  safety.assess(
                      new SafetyInput(
                          SafetySource.MESSAGE,
                          content.patientId(),
                          content.messageId(),
                          content.body(),
                          languageOf(content.patientId()))));
    } catch (RuntimeException e) {
      log.error(
          "Safety assessment of a message failed; the message itself was unaffected ({})",
          e.getClass().getSimpleName());
    }
  }

  @ApplicationModuleListener
  void onJournalEntryWritten(JournalEntryWritten event) {
    try {
      wellbeing
          .journalTextForSafety(event.entryId(), event.patientId())
          .ifPresent(
              text ->
                  safety.assess(
                      new SafetyInput(
                          SafetySource.JOURNAL,
                          event.patientId(),
                          event.entryId(),
                          text,
                          languageOf(event.patientId()))));
    } catch (RuntimeException e) {
      log.error(
          "Safety assessment of a journal entry failed; the entry itself was unaffected ({})",
          e.getClass().getSimpleName());
    }
  }

  private boolean isPatient(UUID userId) {
    return identity.findAccount(userId).map(UserAccount::role).orElse(null) == Role.PATIENT;
  }

  private String languageOf(UUID userId) {
    return identity
        .findAccount(userId)
        .map(UserAccount::locale)
        .map(locale -> locale.getLanguage())
        .orElse(Locale.ENGLISH.getLanguage());
  }
}
