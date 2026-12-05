package com.skirmishchronicle.club;

import com.skirmishchronicle.club.ClubStore.Club;
import com.skirmishchronicle.club.ClubStore.Member;
import com.skirmishchronicle.club.ClubStore.Period;
import com.skirmishchronicle.common.ApiException;
import com.skirmishchronicle.common.CurrentUser;
import com.skirmishchronicle.common.GameSystem;
import com.skirmishchronicle.rating.Elo;
import com.skirmishchronicle.rating.RatedGame;
import com.skirmishchronicle.rating.RatingService;
import com.skirmishchronicle.tournament.domain.ParticipantStatus;
import com.skirmishchronicle.tournament.domain.Tournament;
import com.skirmishchronicle.tournament.domain.TournamentParticipant;
import com.skirmishchronicle.tournament.domain.TournamentStatus;
import com.skirmishchronicle.tournament.repo.ParticipantRepository;
import com.skirmishchronicle.tournament.repo.RoundRepository;
import com.skirmishchronicle.tournament.repo.TournamentRepository;
import com.skirmishchronicle.tournament.service.RoundService;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A team's public page: its members with their ranks, and its achievements. Achievements are worked out from what
 * is already recorded (rated games, tournaments), and count only what a player did while they were in the team;
 * a player who has left stays among the contributors, marked as a former member. Nothing here is awarded by hand.
 */
@Service
public class ClubPageService {

    /** A member on the page. role: OWNER, OFFICER or MEMBER. elo is null until they have played in this game system. */
    public record PageMember(UUID id, String name, String role, String title, Instant since, Integer elo, int games) {
    }

    /** A player's share in an achievement; {@code former}: they are no longer in the team. */
    public record Contributor(UUID id, String name, int value, boolean former) {
    }

    /**
     * An achievement with levels: {@code value} against the rising {@code goals}; {@code level} of them are reached.
     * {@code contributors}: who brought it about, the biggest share first (empty where it has no shares).
     */
    public record Achievement(String code, int value, List<Integer> goals, int level, List<Contributor> contributors) {
    }

    /** you: OWNER, OFFICER, MEMBER or NONE. position / elo: the team's place and mean rating in the list of teams. */
    public record TeamPage(UUID id, String name, Instant createdAt, UUID ownerId, String ownerName, String you,
                           Integer position, Integer elo, int rated, List<PageMember> members,
                           List<Achievement> achievements) {
    }

    private static final int MAX_CONTRIBUTORS = 30;

    private final ClubStore store;
    private final ClubService clubs;
    private final RatingService ratings;
    private final ParticipantRepository participants;
    private final TournamentRepository tournaments;
    private final RoundRepository rounds;
    private final RoundService roundService;

    public ClubPageService(ClubStore store, ClubService clubs, RatingService ratings, ParticipantRepository participants,
                           TournamentRepository tournaments, RoundRepository rounds, RoundService roundService) {
        this.store = store;
        this.clubs = clubs;
        this.ratings = ratings;
        this.participants = participants;
        this.tournaments = tournaments;
        this.rounds = rounds;
        this.roundService = roundService;
    }

    /** The page of a team; open to everybody ({@code actor} may be null). */
    @Transactional(readOnly = true)
    public TeamPage page(CurrentUser actor, UUID id, GameSystem system) {
        Club c = store.find(id).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CLUB_NOT_FOUND"));
        Map<UUID, Elo.Rating> all = ratings.ratings(system);
        List<Member> current = store.membersWithRanks(id);
        List<PageMember> members = new ArrayList<>();
        String you = "NONE";
        for (Member m : current) {
            String role = m.id().equals(c.ownerId()) ? "OWNER" : m.role();
            Elo.Rating r = all.get(m.id());
            boolean played = r != null && r.games > 0;
            members.add(new PageMember(m.id(), m.name(), role, m.title(), m.since(), played ? r.rounded() : null, played ? r.games : 0));
            if (actor != null && m.id().equals(actor.id())) {
                you = role;
            }
        }
        // the owner first, then officers, then the others; within a rank the longest in the team first
        members.sort(Comparator.comparingInt((PageMember m) -> "OWNER".equals(m.role()) ? 0 : "OFFICER".equals(m.role()) ? 1 : 2)
                .thenComparing(PageMember::since));
        ClubService.TeamRow row = clubs.ranking(system).stream().filter(r -> id.equals(r.id())).findFirst().orElse(null);
        return new TeamPage(c.id(), c.name(), c.createdAt(), c.ownerId(), store.userName(c.ownerId()), you,
                row == null || row.elo() == null ? null : row.position(), row == null ? null : row.elo(),
                row == null ? 0 : row.rated(), members, achievements(c, system, all, members));
    }

    // ------------------------------------------------------------------ achievements

    private List<Achievement> achievements(Club c, GameSystem system, Map<UUID, Elo.Rating> all, List<PageMember> members) {
        List<Period> history = store.history(c.id());
        Map<UUID, List<Period>> periods = new HashMap<>();
        Map<UUID, String> names = new HashMap<>();
        for (Period p : history) {
            periods.computeIfAbsent(p.userId(), k -> new ArrayList<>()).add(p);
            names.put(p.userId(), p.name());
        }
        Set<UUID> now = new HashSet<>();
        for (PageMember m : members) {
            now.add(m.id());
        }

        // Games played by somebody while they were in the team (a game between two members counts once).
        Map<UUID, Integer> gamesBy = new HashMap<>();
        Map<UUID, Integer> winsBy = new HashMap<>();
        Map<UUID, Integer> tournamentGamesBy = new HashMap<>();
        int games = 0;
        int wins = 0;
        int tournamentGames = 0;
        for (RatedGame g : ratings.games(system)) {
            boolean a = member(periods, g.playerA(), g.playedAt());
            boolean b = member(periods, g.playerB(), g.playedAt());
            if (!a && !b) {
                continue;
            }
            games++;
            if (g.tournamentId() != null) {
                tournamentGames++;
            }
            double score = g.scoreA();
            if (a) {
                gamesBy.merge(g.playerA(), 1, Integer::sum);
                if (g.tournamentId() != null) {
                    tournamentGamesBy.merge(g.playerA(), 1, Integer::sum);
                }
                if (score > 0.75) {
                    wins++;
                    winsBy.merge(g.playerA(), 1, Integer::sum);
                }
            }
            if (b) {
                gamesBy.merge(g.playerB(), 1, Integer::sum);
                if (g.tournamentId() != null) {
                    tournamentGamesBy.merge(g.playerB(), 1, Integer::sum);
                }
                if (score < 0.25) {
                    wins++;
                    winsBy.merge(g.playerB(), 1, Integer::sum);
                }
            }
        }

        // Tournaments entered while in the team: podiums (top 3 of at least 4 players), and tournaments three or more
        // members went to together.
        Map<UUID, List<UUID>> entered = new LinkedHashMap<>();
        for (UUID userId : periods.keySet()) {
            for (TournamentParticipant p : participants.findByUserId(userId)) {
                if (p.getStatus() == ParticipantStatus.REGISTERED) {
                    entered.computeIfAbsent(p.getTournamentId(), k -> new ArrayList<>()).add(userId);
                }
            }
        }
        Map<UUID, Integer> podiumsBy = new HashMap<>();
        Map<UUID, Integer> togetherBy = new HashMap<>();
        int podiums = 0;
        int together = 0;
        for (Tournament t : tournaments.findAllById(entered.keySet())) {
            if (!t.getStatus().isPublic() || t.getStatus() == TournamentStatus.CANCELLED || t.getGameSystem() != system
                    || t.isTest() || t.getStartsAt() == null) {
                continue;
            }
            List<UUID> there = new ArrayList<>();
            for (UUID userId : entered.get(t.getId())) {
                if (member(periods, userId, t.getStartsAt())) {
                    there.add(userId);
                }
            }
            if (there.isEmpty() || t.getStatus() != TournamentStatus.FINISHED) {
                continue;
            }
            if (there.size() >= 3) {
                together++;
                for (UUID userId : there) {
                    togetherBy.merge(userId, 1, Integer::sum);
                }
            }
            if (rounds.countByTournamentId(t.getId()) == 0) {
                continue;
            }
            List<RoundService.StandingRow> rows = roundService.standings(null, t.getId()).rows();
            if (rows.size() < 4) {
                continue;
            }
            for (RoundService.StandingRow r : rows) {
                if (r.position() <= 3 && there.contains(r.userId())) {
                    podiums++;
                    podiumsBy.merge(r.userId(), 1, Integer::sum);
                }
            }
        }

        // What the team is today.
        Map<UUID, Integer> veterans = new HashMap<>();
        for (PageMember m : members) {
            if (m.elo() != null && m.elo() >= 1600) {
                veterans.put(m.id(), m.elo());
            }
        }
        int years = (int) (ChronoUnit.DAYS.between(c.createdAt(), Instant.now()) / 365);

        List<Achievement> out = new ArrayList<>();
        out.add(achievement("GAMES", games, List.of(25, 100, 250, 500), gamesBy, names, now));
        out.add(achievement("WINS", wins, List.of(10, 50, 150, 300), winsBy, names, now));
        out.add(achievement("TOURNAMENT_GAMES", tournamentGames, List.of(10, 50, 150), tournamentGamesBy, names, now));
        out.add(achievement("PODIUMS", podiums, List.of(1, 5, 15), podiumsBy, names, now));
        out.add(achievement("TOGETHER", together, List.of(1, 5, 15), togetherBy, names, now));
        out.add(achievement("VETERANS", veterans.size(), List.of(1, 3, 5), veterans, names, now));
        out.add(achievement("MEMBERS", members.size(), List.of(3, 5, 10, 20), Map.of(), names, now));
        out.add(achievement("YEARS", years, List.of(1, 2, 3, 5), Map.of(), names, now));
        return out;
    }

    private static Achievement achievement(String code, int value, List<Integer> goals, Map<UUID, Integer> by,
                                           Map<UUID, String> names, Set<UUID> now) {
        int level = 0;
        for (int goal : goals) {
            if (value >= goal) {
                level++;
            }
        }
        List<Contributor> who = new ArrayList<>();
        for (Map.Entry<UUID, Integer> e : by.entrySet()) {
            who.add(new Contributor(e.getKey(), names.getOrDefault(e.getKey(), "?"), e.getValue(), !now.contains(e.getKey())));
        }
        who.sort(Comparator.comparingInt(Contributor::value).reversed().thenComparing(Contributor::name, String.CASE_INSENSITIVE_ORDER));
        return new Achievement(code, value, goals, level, who.size() > MAX_CONTRIBUTORS ? who.subList(0, MAX_CONTRIBUTORS) : who);
    }

    /** Was the player in the team at that moment? */
    private static boolean member(Map<UUID, List<Period>> periods, UUID userId, Instant at) {
        List<Period> mine = userId == null || at == null ? null : periods.get(userId);
        if (mine == null) {
            return false;
        }
        for (Period p : mine) {
            if (!at.isBefore(p.joinedAt()) && (p.leftAt() == null || at.isBefore(p.leftAt()))) {
                return true;
            }
        }
        return false;
    }
}
