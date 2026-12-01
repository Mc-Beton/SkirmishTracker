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
 * A problem, remark or idea reported by a signed-in user. The reporter picks the type; the module is guessed
 * from the page; severity, status, the internal note and the reply are set by the admin in /admin/feedback.
 */
@Entity
@Table(name = "feedback_reports")
public class FeedbackReport extends AbstractEntity {

    /** GAME_DATA: wrong points, stats or rules text – fixed in the content, not in the code. */
    public enum Type {
        BUG, IDEA, QUESTION, GAME_DATA
    }

    public enum Area {
        TOURNAMENTS, LEAGUES, LISTS, GAMES, ONLINE_GAME, MAPS, REPORTS, ACCOUNT, OTHER;

        /** The part of the app a page belongs to. */
        public static Area ofPath(String path) {
            String p = path == null ? "" : path;
            if (p.startsWith("/tables")) {
                return ONLINE_GAME;
            }
            if (p.startsWith("/maps") || p.startsWith("/admin/table") || p.startsWith("/admin/maps3d")) {
                return MAPS;
            }
            if (p.startsWith("/lists") || p.contains("/warband") || p.contains("/ba-list") || p.startsWith("/admin/costs")) {
                return LISTS;
            }
            if (p.startsWith("/tournaments") || p.startsWith("/calendar")) {
                return TOURNAMENTS;
            }
            if (p.startsWith("/leagues") || p.startsWith("/seasons") || p.startsWith("/admin/seasons")) {
                return LEAGUES;
            }
            if (p.startsWith("/games")) {
                return GAMES;
            }
            if (p.startsWith("/admin/reports")) {
                return REPORTS;
            }
            if (p.startsWith("/account") || p.startsWith("/login") || p.startsWith("/register")
                    || p.startsWith("/players") || p.startsWith("/teams")) {
                return ACCOUNT;
            }
            return OTHER;
        }
    }

    public enum Severity {
        BLOCKER, MAJOR, MINOR, COSMETIC
    }

    public enum Status {
        NEW, CONFIRMED, IN_PROGRESS, FIXED, REJECTED, DUPLICATE;

        public boolean closed() {
            return this == FIXED || this == REJECTED || this == DUPLICATE;
        }
    }

    @Id
    private UUID id;

    /** Short number people can quote ("#12"). */
    @Column(nullable = false)
    private int number;

    @Column(name = "user_id")
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Type type;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Area module;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private Severity severity;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(nullable = false, length = 5000)
    private String message;

    @Column(length = 2000)
    private String expected;

    @Column(nullable = false, columnDefinition = "text")
    private String context;

    @Column(name = "admin_note", length = 4000)
    private String adminNote;

    @Column(length = 2000)
    private String reply;

    @Column(name = "duplicate_of")
    private Integer duplicateOf;

    @Column(name = "fixed_in", length = 40)
    private String fixedIn;

    @Column(name = "has_screenshot", nullable = false)
    private boolean hasScreenshot;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    private Long version;

    protected FeedbackReport() {
    }

    public FeedbackReport(int number, UUID userId, Type type, Area module, String message, String expected,
                          String context) {
        this.id = UUID.randomUUID();
        this.number = number;
        this.userId = userId;
        this.type = type;
        this.module = module;
        this.status = Status.NEW;
        this.message = message;
        this.expected = expected;
        this.context = context;
        this.createdAt = Instant.now();
        this.updatedAt = createdAt;
    }

    /** The admin's classification and answer. */
    public void triage(Type type, Area module, Severity severity, Status status, String adminNote, String reply,
                       Integer duplicateOf, String fixedIn) {
        this.type = type;
        this.module = module;
        this.severity = severity;
        this.status = status;
        this.adminNote = adminNote;
        this.reply = reply;
        this.duplicateOf = duplicateOf;
        this.fixedIn = fixedIn;
        this.updatedAt = Instant.now();
    }

    public void setHasScreenshot(boolean hasScreenshot) {
        this.hasScreenshot = hasScreenshot;
    }

    @Override
    public UUID getId() {
        return id;
    }

    public int getNumber() {
        return number;
    }

    public UUID getUserId() {
        return userId;
    }

    public Type getType() {
        return type;
    }

    public Area getModule() {
        return module;
    }

    public Severity getSeverity() {
        return severity;
    }

    public Status getStatus() {
        return status;
    }

    public String getMessage() {
        return message;
    }

    public String getExpected() {
        return expected;
    }

    public String getContext() {
        return context;
    }

    public String getAdminNote() {
        return adminNote;
    }

    public String getReply() {
        return reply;
    }

    public Integer getDuplicateOf() {
        return duplicateOf;
    }

    public String getFixedIn() {
        return fixedIn;
    }

    public boolean hasScreenshot() {
        return hasScreenshot;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
