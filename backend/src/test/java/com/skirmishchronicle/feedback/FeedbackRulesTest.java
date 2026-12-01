package com.skirmishchronicle.feedback;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.skirmishchronicle.feedback.FeedbackReport.Area;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class FeedbackRulesTest {

    @Test
    void theModuleIsGuessedFromThePage() {
        assertEquals(Area.ONLINE_GAME, Area.ofPath("/tables/3f2c"));
        assertEquals(Area.LISTS, Area.ofPath("/tournaments/3f2c/warband"));
        assertEquals(Area.TOURNAMENTS, Area.ofPath("/tournaments/3f2c/manage"));
        assertEquals(Area.MAPS, Area.ofPath("/admin/maps3d"));
        assertEquals(Area.LEAGUES, Area.ofPath("/seasons"));
        assertEquals(Area.OTHER, Area.ofPath("/"));
        assertEquals(Area.OTHER, Area.ofPath(null));
    }

    @Test
    void theSameErrorHasOneFingerprintWhateverTheIdsLineNumbersAndBuildHashes() {
        String a = FeedbackService.fingerprint("TypeError: x is undefined at table 0b6f1c1e-7a2b-4c3d-9e8f-001122334455",
                "TypeError: x is undefined\n    at render (/_next/static/chunks/4f9a1c2b7d3e.js:1:20417)\n    at step (app.js:10:5)");
        String b = FeedbackService.fingerprint("TypeError: x is undefined at table 9c1d2e3f-1111-4222-8333-aabbccddeeff",
                "TypeError: x is undefined\n    at render (/_next/static/chunks/0a1b2c3d4e5f.js:1:31880)\n    at step (app.js:12:9)");
        assertEquals(a, b);
        assertEquals(64, a.length());
        assertNotEquals(a, FeedbackService.fingerprint("TypeError: y is undefined", null));
    }

    @Test
    void automaticErrorsAreLimitedPerUserAndHour() {
        FeedbackService service = new FeedbackService(null, null, null, null, null, null, null, null);
        UUID user = UUID.randomUUID();
        long now = 1_000_000L;
        for (int i = 0; i < FeedbackService.ERRORS_PER_HOUR; i++) {
            assertTrue(service.withinErrorLimit(user, now));
        }
        assertFalse(service.withinErrorLimit(user, now + 1000));
        assertTrue(service.withinErrorLimit(UUID.randomUUID(), now));
        assertTrue(service.withinErrorLimit(user, now + 3_600_000L));
    }
}
