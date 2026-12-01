package com.skirmishchronicle.feedback;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.skirmishchronicle.audit.AuditService;
import com.skirmishchronicle.common.ApiException;
import com.skirmishchronicle.common.CurrentUser;
import com.skirmishchronicle.feedback.FeedbackReport.Area;
import com.skirmishchronicle.feedback.FeedbackReport.Severity;
import com.skirmishchronicle.feedback.FeedbackReport.Status;
import com.skirmishchronicle.feedback.FeedbackReport.Type;
import com.skirmishchronicle.identity.domain.Role;
import com.skirmishchronicle.identity.domain.User;
import com.skirmishchronicle.identity.repo.UserRepository;
import com.skirmishchronicle.identity.service.MailService;
import com.skirmishchronicle.notification.NotificationService;
import com.skirmishchronicle.notification.NotificationType;
import com.skirmishchronicle.table.library.ImageCheck;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Feedback from signed-in users (reports with a classification the admin sets) and unhandled browser errors the
 * app sends on its own (grouped by fingerprint). Reports: the reporter sees only their own; everything else is
 * for the admin.
 */
@Service
public class FeedbackService {

    public static final int MIN_MESSAGE = 10;
    public static final int MAX_MESSAGE = 5000;
    public static final int MAX_EXPECTED = 2000;
    public static final int MAX_NOTE = 4000;
    public static final int MAX_REPLY = 2000;
    public static final int MAX_FIXED_IN = 40;
    public static final int MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
    public static final int MAX_CONTEXT_ERRORS = 10;
    static final int REPORTS_PER_HOUR = 10;
    static final int ERRORS_PER_HOUR = 30;
    private static final Duration SCREENSHOT_WINDOW = Duration.ofMinutes(15);
    private static final Duration KEEP_ERRORS = Duration.ofDays(90);
    private static final Duration KEEP_CLOSED_SCREENSHOTS = Duration.ofDays(180);
    private static final Set<Status> CLOSED = EnumSet.of(Status.FIXED, Status.REJECTED, Status.DUPLICATE);
    private static final String AUDIT_TYPE = "FEEDBACK";

    /** Where and in what the problem happened; collected by the app, never typed by the user. */
    public record Context(String path, String system, String appVersion, String userAgent, String viewport,
                          String locale, List<String> errors) {
    }

    public record CreateInput(Type type, String message, String expected, Context context) {
    }

    public record MineView(UUID id, int number, Type type, Status status, String message, String reply,
                           String fixedIn, Integer duplicateOf, boolean hasScreenshot, Instant createdAt,
                           Instant updatedAt) {
    }

    public record AdminView(UUID id, int number, UUID userId, String reporter, Type type, Area module,
                            Severity severity, Status status, String message, String expected, Context context,
                            String adminNote, String reply, Integer duplicateOf, String fixedIn,
                            boolean hasScreenshot, Instant createdAt, Instant updatedAt) {
    }

    public record TriageInput(Type type, Area module, Severity severity, Status status, String adminNote,
                              String reply, Integer duplicateOf, String fixedIn) {
    }

    public record ErrorInput(String message, String stack, String path, String appVersion) {
    }

    public record ErrorView(UUID id, String message, String stack, String path, String appVersion, String userAgent,
                            int occurrences, String lastUser, ClientError.Status status, Instant firstSeen,
                            Instant lastSeen) {
    }

    private final FeedbackRepository reports;
    private final FeedbackScreenshotRepository screenshots;
    private final ClientErrorRepository errors;
    private final UserRepository users;
    private final NotificationService notifications;
    private final MailService mail;
    private final AuditService audit;
    private final ObjectMapper mapper;
    /** userId -> [window start (ms), errors accepted in the window]; in memory is enough for one instance. */
    private final Map<UUID, long[]> errorWindows = new ConcurrentHashMap<>();

    public FeedbackService(FeedbackRepository reports, FeedbackScreenshotRepository screenshots,
                           ClientErrorRepository errors, UserRepository users, NotificationService notifications,
                           MailService mail, AuditService audit, ObjectMapper mapper) {
        this.reports = reports;
        this.screenshots = screenshots;
        this.errors = errors;
        this.users = users;
        this.notifications = notifications;
        this.mail = mail;
        this.audit = audit;
        this.mapper = mapper;
    }

    // ------------------------------------------------------------------ reporter

    @Transactional
    public MineView create(CurrentUser actor, CreateInput input, String userAgent) {
        requireUser(actor);
        if (input == null || input.type() == null) {
            throw invalid();
        }
        String message = input.message() == null ? "" : input.message().strip();
        if (message.length() < MIN_MESSAGE || message.length() > MAX_MESSAGE) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "FEEDBACK_MESSAGE_LENGTH");
        }
        String expected = blankToNull(input.expected());
        if (expected != null && expected.length() > MAX_EXPECTED) {
            throw invalid();
        }
        if (reports.countByUserIdAndCreatedAtAfter(actor.id(), Instant.now().minus(Duration.ofHours(1)))
                >= REPORTS_PER_HOUR) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED");
        }
        Context context = clean(input.context(), userAgent);
        FeedbackReport r = reports.save(new FeedbackReport((int) reports.nextNumber(), actor.id(), input.type(),
                Area.ofPath(context.path()), message, expected, write(context)));

        String reporter = users.findById(actor.id()).map(User::getDisplayName).orElse("?");
        List<UUID> admins = users.findIdsByRole(Role.ADMIN).stream().filter(id -> !id.equals(actor.id())).toList();
        notifications.notifyAll(admins, NotificationType.FEEDBACK_NEW,
                Map.of("number", r.getNumber(), "type", r.getType().name(), "player", reporter), "/admin/feedback");
        mail.sendToSupport("WarBracket – zgłoszenie #" + r.getNumber() + " (" + r.getType() + ", " + r.getModule() + ")",
                "Od / from: " + oneLine(reporter) + "\nStrona / page: " + oneLine(String.valueOf(context.path()))
                        + "\n\n" + message + (expected == null ? "" : "\n\nOczekiwane / expected:\n" + expected));
        return toMine(r);
    }

    /** One picture per report, added by its author right after sending it. */
    @Transactional
    public void attachScreenshot(CurrentUser actor, UUID reportId, byte[] bytes) {
        requireUser(actor);
        FeedbackReport r = reports.findById(reportId).filter(x -> actor.id().equals(x.getUserId()))
                .orElseThrow(FeedbackService::notFound);
        if (r.hasScreenshot() || r.getCreatedAt().isBefore(Instant.now().minus(SCREENSHOT_WINDOW))) {
            throw new ApiException(HttpStatus.CONFLICT, "FEEDBACK_SCREENSHOT_LOCKED");
        }
        ImageCheck.Info info = bytes.length > MAX_SCREENSHOT_BYTES ? null : ImageCheck.inspect(bytes);
        if (info == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "FEEDBACK_SCREENSHOT_INVALID");
        }
        screenshots.save(new FeedbackScreenshot(r.getId(), info.contentType(), bytes));
        r.setHasScreenshot(true);
        reports.save(r);
    }

    @Transactional(readOnly = true)
    public List<MineView> mine(CurrentUser actor) {
        requireUser(actor);
        return reports.findTop100ByUserIdOrderByCreatedAtDesc(actor.id()).stream().map(FeedbackService::toMine).toList();
    }

    // ------------------------------------------------------------------ admin

    @Transactional(readOnly = true)
    public List<AdminView> all(CurrentUser actor) {
        requireAdmin(actor);
        List<FeedbackReport> rows = reports.findTop500ByOrderByCreatedAtDesc();
        Map<UUID, String> names = names(rows.stream().map(FeedbackReport::getUserId).toList());
        return rows.stream().map(r -> admin(r, names)).toList();
    }

    @Transactional
    public AdminView triage(CurrentUser actor, UUID id, TriageInput input) {
        requireAdmin(actor);
        FeedbackReport r = reports.findById(id).orElseThrow(FeedbackService::notFound);
        if (input == null || input.type() == null || input.module() == null || input.status() == null) {
            throw invalid();
        }
        String note = blankToNull(input.adminNote());
        String reply = blankToNull(input.reply());
        String fixedIn = blankToNull(input.fixedIn());
        if ((note != null && note.length() > MAX_NOTE) || (reply != null && reply.length() > MAX_REPLY)
                || (fixedIn != null && fixedIn.length() > MAX_FIXED_IN)) {
            throw invalid();
        }
        Integer duplicateOf = null;
        if (input.status() == Status.DUPLICATE) {
            duplicateOf = input.duplicateOf();
            if (duplicateOf == null || duplicateOf == r.getNumber() || reports.findByNumber(duplicateOf).isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "FEEDBACK_DUPLICATE_NOT_FOUND");
            }
        }
        boolean tellReporter = r.getStatus() != input.status() || !Objects.equals(r.getReply(), reply);
        r.triage(input.type(), input.module(), input.severity(), input.status(), note, reply, duplicateOf, fixedIn);
        reports.save(r);
        audit.record(actor.id(), AUDIT_TYPE, r.getId(), "FEEDBACK_TRIAGED", "#" + r.getNumber() + " " + r.getStatus()
                + (r.getSeverity() == null ? "" : " " + r.getSeverity()));
        if (tellReporter && r.getUserId() != null && !r.getUserId().equals(actor.id())) {
            notifications.notify(r.getUserId(), NotificationType.FEEDBACK_UPDATED,
                    Map.of("number", r.getNumber(), "status", r.getStatus().name()), "/feedback");
        }
        return admin(r, names(List.of(r.getUserId() == null ? actor.id() : r.getUserId())));
    }

    @Transactional(readOnly = true)
    public FeedbackScreenshot screenshot(CurrentUser actor, UUID reportId) {
        requireAdmin(actor);
        return screenshots.findById(reportId).orElseThrow(FeedbackService::notFound);
    }

    // ------------------------------------------------------------------ automatic errors

    /** Never throws for bad input – an error report must not cause another error in the browser. */
    @Transactional
    public void recordError(CurrentUser actor, ErrorInput input, String userAgent) {
        if (actor == null || input == null || input.message() == null || input.message().isBlank()
                || !withinErrorLimit(actor.id(), System.currentTimeMillis())) {
            return;
        }
        String message = cut(oneLine(input.message().strip()), 500);
        String stack = input.stack() == null || input.stack().isBlank() ? null : cut(input.stack().strip(), 4000);
        String path = cleanPath(input.path());
        String version = cut(blankToNull(input.appVersion()), 20);
        String agent = cut(blankToNull(userAgent), 300);
        String fingerprint = fingerprint(message, stack);
        ClientError e = errors.findByFingerprint(fingerprint).orElse(null);
        if (e == null) {
            errors.save(new ClientError(fingerprint, message, stack, path, version, agent, actor.id()));
        } else {
            e.seen(path, version, agent, actor.id());
            errors.save(e);
        }
    }

    @Transactional(readOnly = true)
    public List<ErrorView> errors(CurrentUser actor) {
        requireAdmin(actor);
        List<ClientError> rows = errors.findTop300ByOrderByLastSeenDesc();
        Map<UUID, String> names = names(rows.stream().map(ClientError::getLastUserId).toList());
        return rows.stream().map(e -> error(e, names)).toList();
    }

    @Transactional
    public ErrorView setErrorStatus(CurrentUser actor, UUID id, ClientError.Status status) {
        requireAdmin(actor);
        ClientError e = errors.findById(id).orElseThrow(FeedbackService::notFound);
        if (status == null) {
            throw invalid();
        }
        e.setStatus(status);
        errors.save(e);
        return error(e, names(List.of(e.getLastUserId() == null ? actor.id() : e.getLastUserId())));
    }

    @Scheduled(cron = "0 25 4 * * *")
    @Transactional
    public void cleanup() {
        Instant now = Instant.now();
        errors.deleteLastSeenBefore(now.minus(KEEP_ERRORS));
        screenshots.deleteOfClosedBefore(CLOSED, now.minus(KEEP_CLOSED_SCREENSHOTS));
        reports.clearScreenshotFlags(CLOSED, now.minus(KEEP_CLOSED_SCREENSHOTS));
        errorWindows.clear();
    }

    // ------------------------------------------------------------------ helpers

    /** Same error = same message and the same top of the stack, ignoring ids, numbers and build hashes. */
    static String fingerprint(String message, String stack) {
        StringBuilder key = new StringBuilder(normalize(message));
        if (stack != null) {
            stack.lines().map(String::strip).filter(l -> !l.isEmpty()).limit(4)
                    .forEach(l -> key.append('\n').append(normalize(l)));
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(key.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private static String normalize(String s) {
        return s.replaceAll("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}", "<id>")
                .replaceAll("[0-9a-f]{8,}", "<hash>")
                .replaceAll("\\d+", "0");
    }

    boolean withinErrorLimit(UUID userId, long now) {
        long[] w = errorWindows.compute(userId, (k, old) ->
                old == null || now - old[0] >= 3_600_000L ? new long[] {now, 0} : old);
        synchronized (w) {
            return ++w[1] <= ERRORS_PER_HOUR;
        }
    }

    private Context clean(Context c, String userAgent) {
        if (c == null) {
            return new Context(null, null, null, cut(blankToNull(userAgent), 300), null, null, List.of());
        }
        List<String> errs = new ArrayList<>();
        if (c.errors() != null) {
            c.errors().stream().filter(Objects::nonNull).limit(MAX_CONTEXT_ERRORS).forEach(e -> errs.add(cut(e, 500)));
        }
        return new Context(cleanPath(c.path()), cut(blankToNull(c.system()), 20), cut(blankToNull(c.appVersion()), 20),
                cut(blankToNull(userAgent), 300), cut(blankToNull(c.viewport()), 20), cut(blankToNull(c.locale()), 5),
                List.copyOf(errs));
    }

    /** Only the path: query strings and fragments can carry tokens (password reset, e-mail confirmation). */
    private static String cleanPath(String path) {
        String p = blankToNull(path);
        if (p == null) {
            return null;
        }
        int cutAt = p.length();
        for (char ch : new char[] {'?', '#'}) {
            int i = p.indexOf(ch);
            if (i >= 0 && i < cutAt) {
                cutAt = i;
            }
        }
        return cut(oneLine(p.substring(0, cutAt)), 300);
    }

    private static MineView toMine(FeedbackReport r) {
        return new MineView(r.getId(), r.getNumber(), r.getType(), r.getStatus(), r.getMessage(), r.getReply(),
                r.getFixedIn(), r.getDuplicateOf(), r.hasScreenshot(), r.getCreatedAt(), r.getUpdatedAt());
    }

    private AdminView admin(FeedbackReport r, Map<UUID, String> names) {
        return new AdminView(r.getId(), r.getNumber(), r.getUserId(),
                r.getUserId() == null ? null : names.get(r.getUserId()), r.getType(), r.getModule(), r.getSeverity(),
                r.getStatus(), r.getMessage(), r.getExpected(), read(r.getContext()), r.getAdminNote(), r.getReply(),
                r.getDuplicateOf(), r.getFixedIn(), r.hasScreenshot(), r.getCreatedAt(), r.getUpdatedAt());
    }

    private static ErrorView error(ClientError e, Map<UUID, String> names) {
        return new ErrorView(e.getId(), e.getMessage(), e.getStack(), e.getPath(), e.getAppVersion(), e.getUserAgent(),
                e.getOccurrences(), e.getLastUserId() == null ? null : names.get(e.getLastUserId()), e.getStatus(),
                e.getFirstSeen(), e.getLastSeen());
    }

    private Map<UUID, String> names(List<UUID> ids) {
        Map<UUID, String> out = new HashMap<>();
        users.findAllById(ids.stream().filter(Objects::nonNull).distinct().toList())
                .forEach(u -> out.put(u.getId(), u.getDisplayName()));
        return out;
    }

    private Context read(String json) {
        try {
            return mapper.readValue(json, Context.class);
        } catch (JsonProcessingException ex) {
            return new Context(null, null, null, null, null, null, List.of());
        }
    }

    private String write(Context context) {
        try {
            return mapper.writeValueAsString(context);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private static String cut(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }

    /** No line breaks in values that end up in a mail or a one-line summary. */
    private static String oneLine(String s) {
        return s.replaceAll("[\\r\\n\\t]+", " ");
    }

    private static void requireUser(CurrentUser actor) {
        if (actor == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED");
        }
    }

    private static void requireAdmin(CurrentUser actor) {
        if (actor == null || !actor.admin()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN");
        }
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "FEEDBACK_INVALID");
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "FEEDBACK_NOT_FOUND");
    }
}
