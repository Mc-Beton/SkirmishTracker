package com.skirmishchronicle.feedback;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface FeedbackRepository extends JpaRepository<FeedbackReport, UUID> {

    @Query(value = "select nextval('feedback_number_seq')", nativeQuery = true)
    long nextNumber();

    List<FeedbackReport> findTop100ByUserIdOrderByCreatedAtDesc(UUID userId);

    List<FeedbackReport> findTop500ByOrderByCreatedAtDesc();

    Optional<FeedbackReport> findByNumber(int number);

    long countByUserIdAndCreatedAtAfter(UUID userId, Instant after);

    /** After the pictures of long-closed reports were deleted. */
    @Modifying
    @Query("update FeedbackReport r set r.hasScreenshot = false where r.hasScreenshot = true "
            + "and r.status in :closed and r.updatedAt < :before")
    int clearScreenshotFlags(Collection<FeedbackReport.Status> closed, Instant before);
}
