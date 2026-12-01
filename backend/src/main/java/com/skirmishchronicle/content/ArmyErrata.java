package com.skirmishchronicle.content;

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
 * A set of changes to point costs and army lists made in the admin panel. A fix applies at once; a seasonal
 * errata waits (SCHEDULED) for its effective date. Applied errata are never edited – a later one overrides them.
 */
@Entity
@Table(name = "army_errata")
public class ArmyErrata extends AbstractEntity {

    public enum Status {
        SCHEDULED, APPLIED, CANCELLED
    }

    @Id
    private UUID id;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(length = 1000)
    private String note;

    @Column(name = "effective_at", nullable = false)
    private Instant effectiveAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    /** JSON list of {@link ArmyChange}. */
    @Column(nullable = false, columnDefinition = "text")
    private String changes;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "applied_at")
    private Instant appliedAt;

    @Column(name = "flagged_lists")
    private Integer flaggedLists;

    @Version
    private Long version;

    protected ArmyErrata() {
    }

    public ArmyErrata(String title, String note, Instant effectiveAt, String changes, UUID createdBy) {
        this.id = UUID.randomUUID();
        this.title = title;
        this.note = note;
        this.effectiveAt = effectiveAt;
        this.status = Status.SCHEDULED;
        this.changes = changes;
        this.createdBy = createdBy;
        this.createdAt = Instant.now();
    }

    public void markApplied(Instant when, int flaggedLists) {
        this.status = Status.APPLIED;
        this.appliedAt = when;
        this.flaggedLists = flaggedLists;
    }

    public void cancel() {
        this.status = Status.CANCELLED;
    }

    @Override
    public UUID getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public String getNote() {
        return note;
    }

    public Instant getEffectiveAt() {
        return effectiveAt;
    }

    public Status getStatus() {
        return status;
    }

    public String getChanges() {
        return changes;
    }

    public UUID getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getAppliedAt() {
        return appliedAt;
    }

    public Integer getFlaggedLists() {
        return flaggedLists;
    }
}
