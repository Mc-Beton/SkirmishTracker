package com.skirmishchronicle.content;

import com.skirmishchronicle.common.CurrentUser;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin panel for point costs (/admin/costs). ADMIN only: SecurityConfig restricts /api/admin/** and the service
 * checks the role again.
 */
@RestController
@RequestMapping("/api/admin/army")
public class ArmyAdminController {

    private final ArmyErrataService service;

    public ArmyAdminController(ArmyErrataService service) {
        this.service = service;
    }

    /** Current characters and upgrades with their costs, plus scheduled and past errata. */
    @GetMapping
    public ArmyErrataService.AdminView view() {
        return service.view();
    }

    /** A fix (no date, or a date that is not in the future) applies at once; otherwise it is scheduled. */
    @PostMapping("/errata")
    @ResponseStatus(HttpStatus.CREATED)
    public ArmyErrataService.AdminView create(@RequestBody ArmyErrataService.CreateInput input,
                                              @AuthenticationPrincipal Jwt jwt) {
        return service.create(CurrentUser.from(jwt), input);
    }

    /** Withdraws an erratum that has not taken effect yet. */
    @DeleteMapping("/errata/{id}")
    public ArmyErrataService.AdminView cancel(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        return service.cancel(CurrentUser.from(jwt), id);
    }
}
