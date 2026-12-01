package com.skirmishchronicle.content;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Applies errata changes on top of the imported army lists. Pure – no state, no database. */
public final class ArmyOverlay {

    /** Current army lists plus what the admin panel needs to know about each entry. */
    public record Result(ArmyContent armies, Set<String> retiredUnits, Set<String> retiredItems,
                         Set<String> customUnits, Set<String> customItems) {
    }

    private ArmyOverlay() {
    }

    public static Result apply(ArmyContent base, List<ArmyChange> changes) {
        Map<String, ArmyContent.Unit> units = new LinkedHashMap<>();
        base.units().forEach(u -> units.put(u.code(), u));
        Map<String, ArmyContent.Item> items = new LinkedHashMap<>();
        base.items().forEach(i -> items.put(i.code(), i));
        Map<String, Set<String>> unitLists = membership(base.lists());
        Map<String, Set<String>> itemLists = membership(base.itemLists());
        Set<String> retiredUnits = new HashSet<>();
        Set<String> retiredItems = new HashSet<>();
        Set<String> customUnits = new HashSet<>();
        Set<String> customItems = new HashSet<>();

        for (ArmyChange c : changes) {
            if (c == null || c.kind() == null || c.code() == null) {
                continue;
            }
            if (c.kind() == ArmyChange.Kind.UNIT) {
                ArmyContent.Unit old = units.get(c.code());
                if (c.create() ? old != null : old == null) {
                    continue;
                }
                String name = c.name() != null ? c.name() : old == null ? c.code() : old.name();
                int points = c.points() != null ? c.points() : old == null ? 0 : old.points();
                units.put(c.code(), new ArmyContent.Unit(c.code(), name, points));
                if (c.create()) {
                    customUnits.add(c.code());
                }
                if (c.lists() != null) {
                    unitLists.put(c.code(), new LinkedHashSet<>(c.lists()));
                }
                retire(retiredUnits, c);
            } else {
                ArmyContent.Item old = items.get(c.code());
                if (c.create() ? old != null : old == null) {
                    continue;
                }
                String name = c.name() != null ? c.name() : old == null ? c.code() : old.name();
                int points = c.points() != null ? c.points() : old == null ? 0 : old.points();
                Integer reducedPoints = old == null ? null : old.reducedPoints();
                GameContent.Localized reducedNote = old == null ? null : old.reducedNote();
                if (c.reduced() != null) {
                    reducedPoints = c.reduced().points();
                    reducedNote = reducedPoints == null ? null : new GameContent.Localized(
                            c.reduced().notePl() == null ? "" : c.reduced().notePl(),
                            c.reduced().noteEn() == null ? "" : c.reduced().noteEn());
                }
                Integer limit = c.limit() != null ? c.limit().value() : old == null ? null : old.limit();
                items.put(c.code(), new ArmyContent.Item(c.code(), name, points, reducedPoints, reducedNote, limit));
                if (c.create()) {
                    customItems.add(c.code());
                }
                if (c.lists() != null) {
                    itemLists.put(c.code(), new LinkedHashSet<>(c.lists()));
                }
                retire(retiredItems, c);
            }
        }

        List<String> factionKeys = base.factions().stream().map(ArmyContent.ArmyFaction::code).toList();
        List<String> itemKeys = new ArrayList<>();
        itemKeys.add(ArmyContent.NEUTRAL);
        itemKeys.addAll(factionKeys);
        ArmyContent armies = new ArmyContent(base.source(), base.factions(), List.copyOf(units.values()),
                lists(factionKeys, base.lists(), units.keySet(), unitLists, retiredUnits),
                List.copyOf(items.values()),
                lists(itemKeys, base.itemLists(), items.keySet(), itemLists, retiredItems));
        return new Result(armies, Set.copyOf(retiredUnits), Set.copyOf(retiredItems), Set.copyOf(customUnits),
                Set.copyOf(customItems));
    }

    /** Lists an entry belongs to in the result (also for retired entries, which are in no selectable list). */
    public static Map<String, Set<String>> membership(Map<String, List<String>> lists) {
        Map<String, Set<String>> out = new LinkedHashMap<>();
        lists.forEach((list, codes) -> codes.forEach(
                code -> out.computeIfAbsent(code, k -> new LinkedHashSet<>()).add(list)));
        return out;
    }

    private static void retire(Set<String> retired, ArmyChange c) {
        if (c.retired() != null) {
            if (c.retired()) {
                retired.add(c.code());
            } else {
                retired.remove(c.code());
            }
        }
    }

    /** Selectable codes per list: the imported order first, entries added later after it; retired ones left out. */
    private static Map<String, List<String>> lists(List<String> keys, Map<String, List<String>> baseLists,
                                                   Set<String> allCodes, Map<String, Set<String>> membership,
                                                   Set<String> retired) {
        Map<String, List<String>> out = new LinkedHashMap<>();
        for (String key : keys) {
            Set<String> codes = new LinkedHashSet<>();
            for (String code : baseLists.getOrDefault(key, List.of())) {
                if (member(membership, code, key) && !retired.contains(code)) {
                    codes.add(code);
                }
            }
            for (String code : allCodes) {
                if (member(membership, code, key) && !retired.contains(code)) {
                    codes.add(code);
                }
            }
            if (!codes.isEmpty() || baseLists.containsKey(key)) {
                out.put(key, List.copyOf(codes));
            }
        }
        return out;
    }

    private static boolean member(Map<String, Set<String>> membership, String code, String list) {
        return membership.getOrDefault(code, Set.of()).contains(list);
    }
}
