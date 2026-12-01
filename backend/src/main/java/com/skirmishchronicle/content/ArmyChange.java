package com.skirmishchronicle.content;

import java.util.List;

/**
 * One change of an erratum: a patch of a character or an upgrade/item. Only the fields that are set change;
 * {@code create} adds a new entry (then {@code name}, {@code points} and {@code lists} are required).
 * {@code reduced} with null points removes the cheaper conditional cost, {@code limit} with a null value removes
 * the per-party limit. {@code lists}: faction codes the entry belongs to (items: also NEUTRAL).
 * {@code retired}: withdrawn from play – the name stays known for old lists and reports, but it cannot be chosen.
 */
public record ArmyChange(Kind kind, String code, boolean create, String name, Integer points, Reduced reduced,
                         Limit limit, List<String> lists, Boolean retired) {

    public enum Kind {
        UNIT, ITEM
    }

    public record Reduced(Integer points, String notePl, String noteEn) {
    }

    public record Limit(Integer value) {
    }
}
