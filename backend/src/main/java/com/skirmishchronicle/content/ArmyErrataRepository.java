package com.skirmishchronicle.content;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ArmyErrataRepository extends JpaRepository<ArmyErrata, UUID> {

    /** Applied errata in the order they took effect – the order their changes are layered in. */
    List<ArmyErrata> findByStatusOrderByAppliedAtAscCreatedAtAsc(ArmyErrata.Status status);

    List<ArmyErrata> findByStatusAndEffectiveAtLessThanEqualOrderByEffectiveAtAscCreatedAtAsc(
            ArmyErrata.Status status, Instant now);

    List<ArmyErrata> findTop100ByOrderByCreatedAtDesc();
}
