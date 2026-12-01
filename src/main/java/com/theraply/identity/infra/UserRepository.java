package com.theraply.identity.infra;

import com.theraply.identity.UserStatus;
import com.theraply.identity.domain.User;
import com.theraply.shared.security.Role;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, UUID> {

  Optional<User> findByEmailNormalized(String emailNormalized);

  boolean existsByEmailNormalized(String emailNormalized);

  /** Checked on every authenticated request, so it loads one column rather than the account. */
  @Query("select u.status from User u where u.id = :id")
  Optional<UserStatus> findStatusById(@Param("id") UUID id);

  /**
   * Administrator search. A null role or status means "no constraint"; the email is always a LIKE
   * pattern (escaped with {@code !}), never null — see {@code AdminUserService.emailPattern}.
   */
  @Query(
      """
      select u from User u
       where (:role is null or u.role = :role)
         and (:status is null or u.status = :status)
         and u.emailNormalized like :email escape '!'
       order by u.createdAt desc
      """)
  Page<User> search(
      @Param("role") Role role,
      @Param("status") UserStatus status,
      @Param("email") String email,
      Pageable pageable);
}
