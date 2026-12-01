package com.skirmishchronicle.identity.repo;

import com.skirmishchronicle.identity.domain.User;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, UUID> {

    /** Ids of the users holding a global role (e.g. the admins to notify). */
    @org.springframework.data.jpa.repository.Query("select u.id from User u join u.roles r where r = :role")
    java.util.List<UUID> findIdsByRole(com.skirmishchronicle.identity.domain.Role role);

    Optional<User> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByDisplayNameIgnoreCase(String displayName);

    Optional<User> findByDisplayNameIgnoreCase(String displayName);

    /** Row lock serializing per-user writes (e.g. numbering saved lists). */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(UUID id);

    java.util.List<User> findTop10ByDisplayNameContainingIgnoreCaseOrderByDisplayNameAsc(String fragment);

    /** Player search without test-tournament dummies. */
    java.util.List<User> findTop10ByDummyFalseAndDisplayNameContainingIgnoreCaseOrderByDisplayNameAsc(String fragment);
}
