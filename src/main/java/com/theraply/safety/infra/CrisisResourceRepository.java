package com.theraply.safety.infra;

import com.theraply.safety.domain.CrisisResource;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CrisisResourceRepository extends JpaRepository<CrisisResource, UUID> {

  List<CrisisResource> findByCountryAndActiveTrue(String country);

  List<CrisisResource> findByActiveTrue();
}
