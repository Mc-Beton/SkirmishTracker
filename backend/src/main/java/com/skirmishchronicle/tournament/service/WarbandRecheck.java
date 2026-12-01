package com.skirmishchronicle.tournament.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.skirmishchronicle.content.ArmyContent;
import com.skirmishchronicle.notification.NotificationService;
import com.skirmishchronicle.notification.NotificationType;
import com.skirmishchronicle.tournament.domain.ListStatus;
import com.skirmishchronicle.tournament.domain.Tournament;
import com.skirmishchronicle.tournament.domain.TournamentParticipant;
import com.skirmishchronicle.tournament.domain.TournamentStatus;
import com.skirmishchronicle.tournament.domain.Warband;
import com.skirmishchronicle.tournament.repo.ParticipantRepository;
import com.skirmishchronicle.tournament.repo.TournamentRepository;
import com.skirmishchronicle.tournament.repo.WarbandRepository;
import com.skirmishchronicle.tournament.service.WarbandService.ItemInput;
import com.skirmishchronicle.tournament.service.WarbandService.StoredUnit;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Re-checks tournament lists when point costs change (an erratum takes effect): every list of a tournament that is
 * not finished gets its total recalculated with the new costs; a list the change made illegal (over the limit,
 * a withdrawn character or upgrade, a new per-party limit) goes to "needs fix" and the player and the organizers
 * are notified. Finished and cancelled tournaments keep their lists as they were played.
 */
@Service
public class WarbandRecheck {

    private static final TypeReference<List<StoredUnit>> STORED = new TypeReference<>() {
    };

    /** New total and the first broken rule (an API error code), null when the list is legal. */
    public record Check(int total, String problem) {
    }

    private final TournamentRepository tournaments;
    private final WarbandRepository warbands;
    private final ParticipantRepository participants;
    private final NotificationService notifications;
    private final ObjectMapper mapper;

    public WarbandRecheck(TournamentRepository tournaments, WarbandRepository warbands,
                          ParticipantRepository participants, NotificationService notifications,
                          ObjectMapper mapper) {
        this.tournaments = tournaments;
        this.warbands = warbands;
        this.participants = participants;
        this.notifications = notifications;
        this.mapper = mapper;
    }

    /** Runs inside the transaction that applies the erratum. Returns the number of lists sent to "needs fix". */
    @Transactional(propagation = Propagation.MANDATORY)
    public int recheck(ArmyContent armies, String errataTitle) {
        int flagged = 0;
        for (Tournament t : tournaments.findAll()) {
            if (t.isBoltAction() || t.getStatus() == TournamentStatus.FINISHED
                    || t.getStatus() == TournamentStatus.CANCELLED) {
                continue;
            }
            List<Warband> lists = warbands.findByTournamentId(t.getId());
            if (lists.isEmpty()) {
                continue;
            }
            Map<UUID, TournamentParticipant> byUser = participants
                    .findByTournamentIdOrderByStatusAscRegisteredAtAsc(t.getId()).stream()
                    .collect(Collectors.toMap(TournamentParticipant::getUserId, p -> p, (a, b) -> a));
            int here = 0;
            for (Warband w : lists) {
                List<StoredUnit> units = read(w.getUnits());
                if (units == null) {
                    continue;
                }
                Check c = check(armies, w.getFaction(), w.getAlliedFaction(), units, t.getPointsLimit());
                boolean totalChanged = c.total() != w.getTotalPoints();
                if (totalChanged) {
                    w.update(w.getFaction(), w.getAlliedFaction(), w.getLeaderInt(), c.total(), w.getUnits());
                    warbands.save(w);
                }
                // Over the limit with an unchanged total was not caused by this erratum – leave it to the organizer.
                boolean causedByErrata = c.problem() != null
                        && (totalChanged || !"WARBAND_OVER_LIMIT".equals(c.problem()));
                TournamentParticipant p = byUser.get(w.getUserId());
                if (!causedByErrata || p == null || p.getListStatus() == ListStatus.NEEDS_FIX) {
                    continue;
                }
                p.setListStatus(ListStatus.NEEDS_FIX);
                participants.save(p);
                notifications.notify(p.getUserId(), NotificationType.LIST_FLAGGED_BY_ERRATA,
                        Map.of("tournament", t.getName(), "errata", errataTitle),
                        "/tournaments/" + t.getId() + "/warband");
                here++;
            }
            if (here > 0) {
                notifications.notifyAll(t.managerIds(), NotificationType.LISTS_FLAGGED_BY_ERRATA,
                        Map.of("tournament", t.getName(), "errata", errataTitle, "count", here),
                        "/tournaments/" + t.getId());
                flagged += here;
            }
        }
        return flagged;
    }

    /** The list rules that depend on the army lists, checked against the given (new) costs. */
    public static Check check(ArmyContent armies, String factionCode, String allied, List<StoredUnit> units,
                              Integer pointsLimit) {
        Map<String, ArmyContent.Unit> unitByCode = new HashMap<>();
        armies.units().forEach(u -> unitByCode.put(u.code(), u));
        Map<String, ArmyContent.Item> itemByCode = new HashMap<>();
        armies.items().forEach(i -> itemByCode.put(i.code(), i));
        ArmyContent.ArmyFaction faction = armies.factions().stream()
                .filter(f -> f.code().equals(factionCode)).findFirst().orElse(null);

        Set<String> allowedUnits = new HashSet<>();
        Set<String> allowedItems = new HashSet<>(armies.itemLists().getOrDefault(ArmyContent.NEUTRAL, List.of()));
        if (faction != null) {
            Set<String> sources = new LinkedHashSet<>();
            sources.add(faction.code());
            sources.addAll(faction.alwaysAvailable());
            if (allied != null && faction.optionalAllies().contains(allied)) {
                sources.add(allied);
            }
            sources.forEach(s -> allowedUnits.addAll(armies.lists().getOrDefault(s, List.of())));
            allowedItems.addAll(armies.itemLists().getOrDefault(faction.code(), List.of()));
        }

        String problem = faction == null ? "FACTION_NOT_FOUND" : null;
        Map<String, Integer> bought = new HashMap<>();
        int total = 0;
        for (StoredUnit u : units) {
            ArmyContent.Unit unit = unitByCode.get(u.unit());
            total += (unit == null ? 0 : unit.points()) + u.extraPoints();
            if (problem == null && (unit == null || !allowedUnits.contains(u.unit()))) {
                problem = "UNIT_NOT_ALLOWED";
            }
            for (ItemInput i : u.items() == null ? List.<ItemInput>of() : u.items()) {
                ArmyContent.Item item = itemByCode.get(i.item());
                if (item != null) {
                    total += i.reduced() && item.reducedPoints() != null ? item.reducedPoints() : item.points();
                }
                if (problem == null && (item == null || !allowedItems.contains(i.item()))) {
                    problem = "ITEM_NOT_ALLOWED";
                }
                if (item != null && item.limit() != null && bought.merge(item.code(), 1, Integer::sum) > item.limit()
                        && problem == null) {
                    problem = "ITEM_LIMIT";
                }
            }
        }
        if (problem == null && pointsLimit != null && total > pointsLimit) {
            problem = "WARBAND_OVER_LIMIT";
        }
        return new Check(total, problem);
    }

    private List<StoredUnit> read(String json) {
        try {
            return mapper.readValue(json, STORED);
        } catch (JsonProcessingException e) {
            return null; // unreadable list: left as it is
        }
    }
}
