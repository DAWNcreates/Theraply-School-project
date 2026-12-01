package com.theraply.scheduling.infra;

import com.theraply.scheduling.domain.AppointmentSeries;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppointmentSeriesRepository extends JpaRepository<AppointmentSeries, UUID> {

  List<AppointmentSeries> findByPatientIdOrderByStartDateDesc(UUID patientId);

  List<AppointmentSeries> findByStatus(AppointmentSeries.Status status);
}
