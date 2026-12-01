package com.skirmishchronicle.feedback;

import com.skirmishchronicle.common.AbstractEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** The picture attached to a report; one per report, readable only by the admin. */
@Entity
@Table(name = "feedback_screenshots")
public class FeedbackScreenshot extends AbstractEntity {

    @Id
    @Column(name = "report_id")
    private UUID reportId;

    @Column(name = "content_type", nullable = false, length = 20)
    private String contentType;

    @Column(nullable = false)
    private byte[] bytes;

    protected FeedbackScreenshot() {
    }

    public FeedbackScreenshot(UUID reportId, String contentType, byte[] bytes) {
        this.reportId = reportId;
        this.contentType = contentType;
        this.bytes = bytes;
    }

    @Override
    public UUID getId() {
        return reportId;
    }

    public String getContentType() {
        return contentType;
    }

    public byte[] getBytes() {
        return bytes;
    }
}
