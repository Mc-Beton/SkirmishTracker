package com.skirmishchronicle.content;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.skirmishchronicle.content.ArmyChange.Kind;
import com.skirmishchronicle.tournament.service.WarbandRecheck;
import com.skirmishchronicle.tournament.service.WarbandService.ItemInput;
import com.skirmishchronicle.tournament.service.WarbandService.StoredUnit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ArmyOverlayTest {

    private static final ArmyContent BASE = new ArmyContent("test",
            List.of(new ArmyContent.ArmyFaction("SOGA", "Soga", true, List.of("GUILD"), List.of()),
                    new ArmyContent.ArmyFaction("GUILD", "Guild", true, List.of(), List.of())),
            List.of(new ArmyContent.Unit("BUSHI", "Bushi", 20), new ArmyContent.Unit("RONIN", "Ronin", 15)),
            Map.of("SOGA", List.of("BUSHI", "RONIN"), "GUILD", List.of("RONIN")),
            List.of(new ArmyContent.Item("POTION", "Potion", 2, null, null, null),
                    new ArmyContent.Item("YARI", "Yari", 3, 2, new GameContent.Localized("pl", "en"), 1)),
            Map.of(ArmyContent.NEUTRAL, List.of("POTION"), "SOGA", List.of("YARI")));

    private static ArmyChange unit(String code, Integer points) {
        return new ArmyChange(Kind.UNIT, code, false, null, points, null, null, null, null);
    }

    @Test
    void noChangesKeepTheImportedLists() {
        ArmyOverlay.Result r = ArmyOverlay.apply(BASE, List.of());
        assertEquals(BASE.units(), r.armies().units());
        assertEquals(BASE.lists(), r.armies().lists());
        assertEquals(BASE.itemLists().get("SOGA"), r.armies().itemLists().get("SOGA"));
    }

    @Test
    void laterChangesOverrideEarlierOnesAndOnlySetFieldsChange() {
        ArmyOverlay.Result r = ArmyOverlay.apply(BASE, List.of(unit("BUSHI", 22), unit("BUSHI", 18),
                new ArmyChange(Kind.ITEM, "YARI", false, null, 4, null, null, null, null)));
        assertEquals(18, r.armies().units().get(0).points());
        assertEquals("Bushi", r.armies().units().get(0).name());
        ArmyContent.Item yari = r.armies().items().get(1);
        assertEquals(4, yari.points());
        assertEquals(2, yari.reducedPoints());
        assertEquals(1, yari.limit());
    }

    @Test
    void reducedCostAndLimitCanBeRemoved() {
        ArmyOverlay.Result r = ArmyOverlay.apply(BASE, List.of(new ArmyChange(Kind.ITEM, "YARI", false, null, null,
                new ArmyChange.Reduced(null, null, null), new ArmyChange.Limit(null), null, null)));
        ArmyContent.Item yari = r.armies().items().get(1);
        assertNull(yari.reducedPoints());
        assertNull(yari.reducedNote());
        assertNull(yari.limit());
    }

    @Test
    void newEntriesJoinTheirListsAndRetiredOnesLeaveThemButKeepTheirName() {
        ArmyOverlay.Result r = ArmyOverlay.apply(BASE, List.of(
                new ArmyChange(Kind.UNIT, "ONMYOJI", true, "Onmyoji", 25, null, null, List.of("SOGA"), null),
                new ArmyChange(Kind.UNIT, "RONIN", false, null, null, null, null, null, true)));
        assertEquals(List.of("BUSHI", "ONMYOJI"), r.armies().lists().get("SOGA"));
        assertEquals(List.of(), r.armies().lists().get("GUILD"));
        assertTrue(r.armies().units().stream().anyMatch(u -> u.code().equals("RONIN")));
        assertTrue(r.retiredUnits().contains("RONIN"));
        assertTrue(r.customUnits().contains("ONMYOJI"));
        // bringing it back
        ArmyOverlay.Result back = ArmyOverlay.apply(BASE, List.of(
                new ArmyChange(Kind.UNIT, "RONIN", false, null, null, null, null, null, true),
                new ArmyChange(Kind.UNIT, "RONIN", false, null, null, null, null, null, false)));
        assertEquals(BASE.lists().get("GUILD"), back.armies().lists().get("GUILD"));
        assertFalse(back.retiredUnits().contains("RONIN"));
    }

    @Test
    void changesToUnknownEntriesAndDuplicateCreatesAreIgnored() {
        ArmyOverlay.Result r = ArmyOverlay.apply(BASE, List.of(unit("NOBODY", 5),
                new ArmyChange(Kind.UNIT, "BUSHI", true, "Other", 1, null, null, List.of("GUILD"), null)));
        assertEquals(BASE.units(), r.armies().units());
        assertEquals(BASE.lists().get("GUILD"), r.armies().lists().get("GUILD"));
    }

    @Test
    void recheckRecalculatesTheTotalAndNamesTheBrokenRule() {
        List<StoredUnit> list = List.of(
                new StoredUnit("BUSHI", 1, null, true, List.of(new ItemInput("YARI", true), new ItemInput("POTION", false))),
                new StoredUnit("RONIN", 0, null, false, List.of()));
        WarbandRecheck.Check ok = WarbandRecheck.check(BASE, "SOGA", null, list, 40);
        assertEquals(20 + 1 + 2 + 2 + 15, ok.total());
        assertNull(ok.problem());

        ArmyContent dearer = ArmyOverlay.apply(BASE, List.of(unit("BUSHI", 22))).armies();
        WarbandRecheck.Check over = WarbandRecheck.check(dearer, "SOGA", null, list, 40);
        assertEquals(42, over.total());
        assertEquals("WARBAND_OVER_LIMIT", over.problem());

        ArmyContent retired = ArmyOverlay.apply(BASE, List.of(
                new ArmyChange(Kind.UNIT, "RONIN", false, null, null, null, null, null, true))).armies();
        assertEquals("UNIT_NOT_ALLOWED", WarbandRecheck.check(retired, "SOGA", null, list, 40).problem());

        ArmyContent moved = ArmyOverlay.apply(BASE, List.of(
                new ArmyChange(Kind.ITEM, "YARI", false, null, null, null, null, List.of("GUILD"), null))).armies();
        assertEquals("ITEM_NOT_ALLOWED", WarbandRecheck.check(moved, "SOGA", null, list, 40).problem());
    }

    @Test
    void codesOfNewEntriesFollowTheImportedOnes() {
        assertEquals("THAROS_ONE_EYED_WOLF", ArmyErrataService.slug("Tharos, One-Eyed Wolf"));
        assertEquals("KASSEN_BUKI_DAIKYUU_TSUKAI", ArmyErrataService.slug("Kassen Buki: Daikyuu-tsukai"));
        assertEquals("ZOLW", ArmyErrataService.slug(" Żółw "));
    }
}
