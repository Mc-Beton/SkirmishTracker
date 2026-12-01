package com.skirmishchronicle.feedback;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface ClientErrorRepository extends JpaRepository<ClientError, UUID> {

    Optional<ClientError> findByFingerprint(String fingerprint);

    List<ClientError> findTop300ByOrderByLastSeenDesc();

    @Modifying
    @Query("delete from ClientError e where e.lastSeen < :before")
    int deleteLastSeenBefore(Instant before);
}
