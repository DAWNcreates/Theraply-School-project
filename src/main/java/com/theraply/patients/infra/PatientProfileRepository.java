package com.theraply.patients.infra;

import com.theraply.patients.domain.PatientProfile;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PatientProfileRepository extends JpaRepository<PatientProfile, UUID> {}
