package com.skirmishchronicle.feedback;

import java.time.Instant;
import java.util.Collection;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface FeedbackScreenshotRepository extends JpaRepository<FeedbackScreenshot, UUID> {

    /** Pictures of reports that were closed long ago (they may show personal data, so they are not kept). */
    @Modifying
    @Query("delete from FeedbackScreenshot s where s.reportId in (select r.id from FeedbackReport r "
            + "where r.status in :closed and r.updatedAt < :before)")
    int deleteOfClosedBefore(Collection<FeedbackReport.Status> closed, Instant before);
}
