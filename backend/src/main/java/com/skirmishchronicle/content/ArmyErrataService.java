package com.skirmishchronicle.content;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.skirmishchronicle.audit.AuditService;
import com.skirmishchronicle.common.ApiException;
import com.skirmishchronicle.common.CurrentUser;
import com.skirmishchronicle.identity.repo.UserRepository;
import com.skirmishchronicle.table.rules.Profiles;
import com.skirmishchronicle.tournament.service.WarbandRecheck;
import jakarta.annotation.PostConstruct;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Point costs and army lists managed from the admin panel. Every change set is an erratum: a fix takes effect at
 * once, a seasonal errata on its effective date (checked every minute). When one takes effect the current army
 * lists are rebuilt (imported lists + all applied errata), tournament lists are re-checked
 * ({@link WarbandRecheck}) and the new costs are swapped in after the transaction commits.
 */
@Service
public class ArmyErrataService {

    public static final int MAX_CHANGES = 300;
    public static final int MAX_POINTS = 500;
    public static final int MAX_LIMIT = 50;
    public static final int MAX_NAME = 80;
    public static final int MAX_CODE = 60;
    public static final int MAX_TITLE = 120;
    public static final int MAX_NOTE = 1000;
    public static final int MAX_REDUCED_NOTE = 200;
    private static final Duration MAX_AHEAD = Duration.ofDays(730);
    private static final String AUDIT_TYPE = "ARMY_ERRATA";
    private static final Logger log = LoggerFactory.getLogger(ArmyErrataService.class);
    private static final TypeReference<List<ArmyChange>> CHANGES = new TypeReference<>() {
    };

    public record UnitRow(String code, String name, int points, List<String> lists, boolean retired, boolean custom,
                          boolean hasProfile) {
    }

    public record ItemRow(String code, String name, int points, Integer reducedPoints, String reducedNotePl,
                          String reducedNoteEn, Integer limit, List<String> lists, boolean retired, boolean custom) {
    }

    public record ErrataView(UUID id, String title, String note, Instant effectiveAt, ArmyErrata.Status status,
                             List<ArmyChange> changes, String createdByName, Instant createdAt, Instant appliedAt,
                             Integer flaggedLists) {
    }

    public record AdminView(List<ArmyContent.ArmyFaction> factions, List<UnitRow> units, List<ItemRow> items,
                            List<ErrataView> errata) {
    }

    /** {@code effectiveAt} null (or not in the future) = a fix that applies at once. */
    public record CreateInput(String title, String note, Instant effectiveAt, List<ArmyChange> changes) {
    }

    private final ArmyErrataRepository errata;
    private final ContentService content;
    private final WarbandRecheck recheck;
    private final Profiles profiles;
    private final UserRepository users;
    private final AuditService audit;
    private final ObjectMapper mapper;
    private final TransactionTemplate tx;
    /** One erratum is applied at a time, and the new costs are swapped in before the next one is looked at. */
    private final Object applying = new Object();
    private volatile ArmyOverlay.Result current;

    public ArmyErrataService(ArmyErrataRepository errata, ContentService content, WarbandRecheck recheck,
                             UserRepository users, AuditService audit, ObjectMapper mapper,
                             PlatformTransactionManager transactionManager) {
        this.errata = errata;
        this.content = content;
        this.recheck = recheck;
        this.profiles = Profiles.load();
        this.users = users;
        this.audit = audit;
        this.mapper = mapper;
        this.tx = new TransactionTemplate(transactionManager);
        this.current = ArmyOverlay.apply(content.baseArmies(), List.of());
    }

    /** Startup: layer the applied errata over the imported lists before the first request is served. */
    @PostConstruct
    void load() {
        swap(ArmyOverlay.apply(content.baseArmies(), appliedChanges()));
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public AdminView view() {
        ArmyOverlay.Result now = current;
        ArmyContent a = now.armies();
        Map<String, Set<String>> unitLists = ArmyOverlay.membership(a.lists());
        Map<String, Set<String>> itemLists = ArmyOverlay.membership(a.itemLists());
        // Retired entries are in no selectable list; show the lists they had so the admin can bring them back.
        Map<String, Set<String>> lastUnitLists = new HashMap<>(ArmyOverlay.membership(content.baseArmies().lists()));
        Map<String, Set<String>> lastItemLists = new HashMap<>(
                ArmyOverlay.membership(content.baseArmies().itemLists()));
        for (ArmyChange c : appliedChanges()) {
            if (c.lists() != null && c.code() != null) {
                (c.kind() == ArmyChange.Kind.UNIT ? lastUnitLists : lastItemLists)
                        .put(c.code(), new LinkedHashSet<>(c.lists()));
            }
        }
        List<UnitRow> units = a.units().stream().map(u -> {
            boolean retired = now.retiredUnits().contains(u.code());
            Set<String> lists = retired ? lastUnitLists.getOrDefault(u.code(), Set.of())
                    : unitLists.getOrDefault(u.code(), Set.of());
            return new UnitRow(u.code(), u.name(), u.points(), List.copyOf(lists), retired,
                    now.customUnits().contains(u.code()), profiles.profile(u.code()).isPresent());
        }).toList();
        List<ItemRow> items = a.items().stream().map(i -> {
            boolean retired = now.retiredItems().contains(i.code());
            Set<String> lists = retired ? lastItemLists.getOrDefault(i.code(), Set.of())
                    : itemLists.getOrDefault(i.code(), Set.of());
            return new ItemRow(i.code(), i.name(), i.points(), i.reducedPoints(),
                    i.reducedNote() == null ? null : i.reducedNote().pl(),
                    i.reducedNote() == null ? null : i.reducedNote().en(), i.limit(), List.copyOf(lists), retired,
                    now.customItems().contains(i.code()));
        }).toList();
        List<ArmyErrata> rows = errata.findTop100ByOrderByCreatedAtDesc();
        Map<UUID, String> names = new HashMap<>();
        users.findAllById(rows.stream().map(ArmyErrata::getCreatedBy).filter(Objects::nonNull).distinct().toList())
                .forEach(u -> names.put(u.getId(), u.getDisplayName()));
        List<ErrataView> history = rows.stream().map(e -> new ErrataView(e.getId(), e.getTitle(), e.getNote(),
                e.getEffectiveAt(), e.getStatus(), read(e.getChanges()),
                e.getCreatedBy() == null ? null : names.get(e.getCreatedBy()), e.getCreatedAt(), e.getAppliedAt(),
                e.getFlaggedLists())).toList();
        return new AdminView(a.factions(), units, items, history);
    }

    // ------------------------------------------------------------------ write

    public AdminView create(CurrentUser actor, CreateInput input) {
        requireAdmin(actor);
        if (input == null || input.title() == null || input.title().isBlank()
                || input.title().strip().length() > MAX_TITLE) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "ERRATA_TITLE_REQUIRED");
        }
        String note = input.note() == null || input.note().isBlank() ? null : input.note().strip();
        if (note != null && note.length() > MAX_NOTE) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "ERRATA_INVALID");
        }
        synchronized (applying) {
            Instant now = Instant.now();
            boolean immediate = input.effectiveAt() == null || !input.effectiveAt().isAfter(now);
            if (!immediate && input.effectiveAt().isAfter(now.plus(MAX_AHEAD))) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "ERRATA_DATE_INVALID");
            }
            List<ArmyChange> changes = normalize(input.changes());
            ArmyOverlay.Result next = tx.execute(s -> {
                ArmyErrata e = new ArmyErrata(input.title().strip(), note, immediate ? now : input.effectiveAt(),
                        write(changes), actor.id());
                errata.save(e);
                audit.record(actor.id(), AUDIT_TYPE, e.getId(), immediate ? "ERRATA_FIX_CREATED" : "ERRATA_SCHEDULED",
                        e.getTitle() + ": " + changes.size() + " changes, effective " + e.getEffectiveAt());
                return immediate ? apply(e) : null;
            });
            if (next != null) {
                swap(next);
            }
        }
        return view();
    }

    /** Only an erratum that has not taken effect yet can be withdrawn. */
    @Transactional
    public AdminView cancel(CurrentUser actor, UUID id) {
        requireAdmin(actor);
        ArmyErrata e = errata.findById(id).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ERRATA_NOT_FOUND"));
        if (e.getStatus() != ArmyErrata.Status.SCHEDULED) {
            throw new ApiException(HttpStatus.CONFLICT, "ERRATA_NOT_SCHEDULED");
        }
        e.cancel();
        errata.save(e);
        audit.record(actor.id(), AUDIT_TYPE, e.getId(), "ERRATA_CANCELLED", e.getTitle());
        return view();
    }

    /** Scheduled errata whose effective date has come; each one in its own transaction. */
    @Scheduled(fixedDelay = 60_000, initialDelay = 20_000)
    public void applyDue() {
        List<UUID> due = errata.findByStatusAndEffectiveAtLessThanEqualOrderByEffectiveAtAscCreatedAtAsc(
                ArmyErrata.Status.SCHEDULED, Instant.now()).stream().map(ArmyErrata::getId).toList();
        for (UUID id : due) {
            synchronized (applying) {
                try {
                    ArmyOverlay.Result next = tx.execute(s -> errata.findById(id)
                            .filter(e -> e.getStatus() == ArmyErrata.Status.SCHEDULED).map(this::apply).orElse(null));
                    if (next != null) {
                        swap(next);
                    }
                } catch (RuntimeException ex) {
                    log.error("Applying army erratum {} failed", id, ex);
                }
            }
        }
    }

    // ------------------------------------------------------------------ internals

    /**
     * Runs in a transaction and returns the army lists with this erratum applied; the caller swaps them in once
     * the transaction has committed.
     */
    private ArmyOverlay.Result apply(ArmyErrata e) {
        List<ArmyChange> all = new ArrayList<>(appliedChanges());
        all.addAll(read(e.getChanges()));
        ArmyOverlay.Result next = ArmyOverlay.apply(content.baseArmies(), all);
        int flagged = recheck.recheck(next.armies(), e.getTitle());
        e.markApplied(Instant.now(), flagged);
        errata.save(e);
        if (e.getCreatedBy() != null) {
            audit.record(e.getCreatedBy(), AUDIT_TYPE, e.getId(), "ERRATA_APPLIED",
                    e.getTitle() + ": " + flagged + " lists sent to needs-fix");
        }
        return next;
    }

    private void swap(ArmyOverlay.Result next) {
        current = next;
        content.replaceArmies(next.armies());
    }

    private List<ArmyChange> appliedChanges() {
        List<ArmyChange> out = new ArrayList<>();
        errata.findByStatusOrderByAppliedAtAscCreatedAtAsc(ArmyErrata.Status.APPLIED)
                .forEach(e -> out.addAll(read(e.getChanges())));
        return out;
    }

    /**
     * Checks the changes against the current lists (and entries created earlier in the same set) and returns them
     * cleaned: trimmed names, generated codes for new entries, de-duplicated lists.
     */
    List<ArmyChange> normalize(List<ArmyChange> input) {
        if (input == null || input.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "ERRATA_EMPTY");
        }
        if (input.size() > MAX_CHANGES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "ERRATA_INVALID");
        }
        ArmyContent a = current.armies();
        Set<String> unitCodes = new HashSet<>();
        a.units().forEach(u -> unitCodes.add(u.code()));
        Set<String> itemCodes = new HashSet<>();
        a.items().forEach(i -> itemCodes.add(i.code()));
        Set<String> factions = new LinkedHashSet<>();
        a.factions().forEach(f -> factions.add(f.code()));
        Set<String> itemListKeys = new LinkedHashSet<>(factions);
        itemListKeys.add(ArmyContent.NEUTRAL);

        List<ArmyChange> out = new ArrayList<>();
        for (ArmyChange c : input) {
            if (c == null || c.kind() == null) {
                throw invalid();
            }
            boolean unit = c.kind() == ArmyChange.Kind.UNIT;
            Set<String> codes = unit ? unitCodes : itemCodes;
            String name = c.name() == null ? null : c.name().strip();
            if (name != null && (name.length() < 2 || name.length() > MAX_NAME)) {
                throw invalid();
            }
            if (c.points() != null && (c.points() < 0 || c.points() > MAX_POINTS)) {
                throw invalid();
            }
            List<String> lists = c.lists() == null ? null : List.copyOf(new LinkedHashSet<>(c.lists()));
            if (lists != null && !(unit ? factions : itemListKeys).containsAll(lists)) {
                throw invalid();
            }
            ArmyChange.Reduced reduced = unit ? null : c.reduced();
            if (reduced != null) {
                if (reduced.points() != null && (reduced.points() < 0 || reduced.points() > MAX_POINTS)) {
                    throw invalid();
                }
                String pl = reduced.notePl() == null ? "" : reduced.notePl().strip();
                String en = reduced.noteEn() == null ? "" : reduced.noteEn().strip();
                if (pl.length() > MAX_REDUCED_NOTE || en.length() > MAX_REDUCED_NOTE) {
                    throw invalid();
                }
                reduced = reduced.points() == null ? new ArmyChange.Reduced(null, null, null)
                        : new ArmyChange.Reduced(reduced.points(), pl, en);
            }
            ArmyChange.Limit limit = unit ? null : c.limit();
            if (limit != null && limit.value() != null && (limit.value() < 1 || limit.value() > MAX_LIMIT)) {
                throw invalid();
            }
            String code;
            if (c.create()) {
                if (name == null || c.points() == null || lists == null || lists.isEmpty()) {
                    throw invalid();
                }
                code = slug(name);
                if (code.isEmpty() || code.length() > MAX_CODE) {
                    throw invalid();
                }
                if (!codes.add(code)) {
                    throw new ApiException(HttpStatus.CONFLICT, "ERRATA_CODE_EXISTS", name);
                }
            } else {
                code = c.code();
                if (code == null || !codes.contains(code)) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "ERRATA_UNKNOWN_ENTRY", code);
                }
                if (name == null && c.points() == null && reduced == null && limit == null && lists == null
                        && c.retired() == null) {
                    throw invalid();
                }
            }
            out.add(new ArmyChange(c.kind(), code, c.create(), name, c.points(), reduced, limit, lists, c.retired()));
        }
        return out;
    }

    /** Same shape as the codes made by tools/import_units.py: ASCII upper case, words joined with underscores. */
    static String slug(String name) {
        String ascii = Normalizer.normalize(name, Normalizer.Form.NFKD).replaceAll("\\p{M}", "")
                .replace('ł', 'l').replace('Ł', 'L');
        return ascii.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
    }

    private static void requireAdmin(CurrentUser actor) {
        if (actor == null || !actor.admin()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN");
        }
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "ERRATA_INVALID");
    }

    private List<ArmyChange> read(String json) {
        try {
            return mapper.readValue(json, CHANGES);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private String write(List<ArmyChange> changes) {
        try {
            return mapper.writeValueAsString(changes);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
