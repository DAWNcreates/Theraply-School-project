package com.theraply.ai.infra;

import com.theraply.ai.domain.AiPatientSetting;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiPatientSettingRepository extends JpaRepository<AiPatientSetting, UUID> {}
