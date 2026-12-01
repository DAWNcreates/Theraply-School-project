package com.theraply.scheduling.infra;

import com.theraply.scheduling.domain.BookingPolicy;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BookingPolicyRepository extends JpaRepository<BookingPolicy, UUID> {}
