package com.theraply.ai.application;

import com.theraply.ai.domain.AiPatientSetting;
import com.theraply.ai.infra.AiPatientSettingRepository;
import java.time.Clock;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What each patient has switched on (section 6.3).
 *
 * <p>Reading a setting never creates a row: a patient who has never touched these settings gets the
 * defaults — smart journal off, personal index on — and no record is made of them having been
 * asked.
 */
@Service
public class AiSettingsService {

  private final AiPatientSettingRepository settings;
  private final Clock clock;

  AiSettingsService(AiPatientSettingRepository settings, Clock clock) {
    this.settings = settings;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public AiPatientSetting forPatient(UUID patientId) {
    return settings
        .findById(patientId)
        .orElseGet(() -> new AiPatientSetting(patientId, clock.instant()));
  }

  @Transactional
  public AiPatientSetting update(UUID patientId, Boolean smartJournal, Boolean personalRag) {
    AiPatientSetting setting =
        settings
            .findById(patientId)
            .orElseGet(() -> new AiPatientSetting(patientId, clock.instant()));
    setting.update(smartJournal, personalRag, clock.instant());
    return settings.save(setting);
  }
}
