package com.skirmishchronicle.feedback;

import com.skirmishchronicle.common.ApiException;
import com.skirmishchronicle.common.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Feedback: signed-in users send reports and see their own (/api/feedback); the admin classifies them and reads
 * the automatic browser errors (/api/admin/** – ADMIN only, see SecurityConfig; the service checks again).
 */
@RestController
public class FeedbackController {

    public record ErrorStatusRequest(ClientError.Status status) {
    }

    private static final Logger log = LoggerFactory.getLogger(FeedbackController.class);

    private final FeedbackService service;

    public FeedbackController(FeedbackService service) {
        this.service = service;
    }

    @PostMapping("/api/feedback")
    @ResponseStatus(HttpStatus.CREATED)
    public FeedbackService.MineView create(@RequestBody FeedbackService.CreateInput input,
                                           @AuthenticationPrincipal Jwt jwt, HttpServletRequest request) {
        return service.create(CurrentUser.from(jwt), input, request.getHeader("User-Agent"));
    }

    /** Raw picture in the body (PNG, JPEG or WebP, up to 4 MB); the type is detected from the bytes. */
    @PutMapping("/api/feedback/{id}/screenshot")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void screenshot(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt, HttpServletRequest request)
            throws IOException {
        if (request.getContentLengthLong() > FeedbackService.MAX_SCREENSHOT_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FEEDBACK_SCREENSHOT_INVALID");
        }
        byte[] bytes;
        try (InputStream in = request.getInputStream()) {
            bytes = in.readNBytes(FeedbackService.MAX_SCREENSHOT_BYTES + 1);
        }
        service.attachScreenshot(CurrentUser.from(jwt), id, bytes);
    }

    @GetMapping("/api/feedback/mine")
    public List<FeedbackService.MineView> mine(@AuthenticationPrincipal Jwt jwt) {
        return service.mine(CurrentUser.from(jwt));
    }

    /** Sent by the app itself when something crashes in the browser. Always answers 204. */
    @PostMapping("/api/client-errors")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clientError(@RequestBody(required = false) FeedbackService.ErrorInput input,
                            @AuthenticationPrincipal Jwt jwt, HttpServletRequest request) {
        try {
            service.recordError(CurrentUser.from(jwt), input, request.getHeader("User-Agent"));
        } catch (RuntimeException ex) {
            // e.g. two browsers reporting the same new error at the same moment (unique fingerprint)
            log.debug("Client error not recorded: {}", ex.toString());
        }
    }

    // ------------------------------------------------------------------ admin

    @GetMapping("/api/admin/feedback")
    public List<FeedbackService.AdminView> all(@AuthenticationPrincipal Jwt jwt) {
        return service.all(CurrentUser.from(jwt));
    }

    @PutMapping("/api/admin/feedback/{id}")
    public FeedbackService.AdminView triage(@PathVariable UUID id, @RequestBody FeedbackService.TriageInput input,
                                            @AuthenticationPrincipal Jwt jwt) {
        return service.triage(CurrentUser.from(jwt), id, input);
    }

    @GetMapping("/api/admin/feedback/{id}/screenshot")
    public ResponseEntity<byte[]> adminScreenshot(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        FeedbackScreenshot s = service.screenshot(CurrentUser.from(jwt), id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(s.getContentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate())
                .header("Content-Disposition", "inline")
                .header("X-Content-Type-Options", "nosniff")
                .body(s.getBytes());
    }

    @GetMapping("/api/admin/client-errors")
    public List<FeedbackService.ErrorView> errors(@AuthenticationPrincipal Jwt jwt) {
        return service.errors(CurrentUser.from(jwt));
    }

    @PutMapping("/api/admin/client-errors/{id}")
    public FeedbackService.ErrorView setErrorStatus(@PathVariable UUID id, @RequestBody ErrorStatusRequest body,
                                                    @AuthenticationPrincipal Jwt jwt) {
        return service.setErrorStatus(CurrentUser.from(jwt), id, body == null ? null : body.status());
    }
}
