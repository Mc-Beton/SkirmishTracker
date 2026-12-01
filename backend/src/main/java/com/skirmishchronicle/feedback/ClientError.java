package com.skirmishchronicle.feedback;

import com.skirmishchronicle.common.AbstractEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * An unhandled error in the browser, sent automatically by the app. The same error (same fingerprint) is one row
 * with a counter. A resolved error that happens again is reopened; an ignored one stays ignored.
 */
@Entity
@Table(name = "client_errors")
public class ClientError extends AbstractEntity {

    public enum Status {
        OPEN, RESOLVED, IGNORED
    }

    @Id
    private UUID id;

    @Column(nullable = false, length = 64)
    private String fingerprint;

    @Column(nullable = false, length = 500)
    private String message;

    @Column(length = 4000)
    private String stack;

    @Column(length = 300)
    private String path;

    @Column(name = "app_version", length = 20)
    private String appVersion;

    @Column(name = "user_agent", length = 300)
    private String userAgent;

    @Column(nullable = false)
    private int occurrences;

    @Column(name = "last_user_id")
    private UUID lastUserId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(name = "first_seen", nullable = false)
    private Instant firstSeen;

    @Column(name = "last_seen", nullable = false)
    private Instant lastSeen;

    @Version
    private Long version;

    protected ClientError() {
    }

    public ClientError(String fingerprint, String message, String stack, String path, String appVersion,
                       String userAgent, UUID userId) {
        this.id = UUID.randomUUID();
        this.fingerprint = fingerprint;
        this.message = message;
        this.stack = stack;
        this.status = Status.OPEN;
        this.firstSeen = Instant.now();
        this.occurrences = 0;
        seen(path, appVersion, userAgent, userId);
    }

    /** Another occurrence: keeps where and in which version it happened last. */
    public void seen(String path, String appVersion, String userAgent, UUID userId) {
        this.occurrences++;
        this.path = path;
        this.appVersion = appVersion;
        this.userAgent = userAgent;
        this.lastUserId = userId;
        this.lastSeen = Instant.now();
        if (status == Status.RESOLVED) {
            status = Status.OPEN;
        }
    }

    public void setStatus(Status status) {
        this.status = status;
    }

    @Override
    public UUID getId() {
        return id;
    }

    public String getFingerprint() {
        return fingerprint;
    }

    public String getMessage() {
        return message;
    }

    public String getStack() {
        return stack;
    }

    public String getPath() {
        return path;
    }

    public String getAppVersion() {
        return appVersion;
    }

    public String getUserAgent() {
        return userAgent;
    }

    public int getOccurrences() {
        return occurrences;
    }

    public UUID getLastUserId() {
        return lastUserId;
    }

    public Status getStatus() {
        return status;
    }

    public Instant getFirstSeen() {
        return firstSeen;
    }

    public Instant getLastSeen() {
        return lastSeen;
    }
}
