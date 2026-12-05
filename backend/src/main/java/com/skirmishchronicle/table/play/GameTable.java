package com.skirmishchronicle.table.play;

import com.skirmishchronicle.common.AbstractEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * One online game. Player A creates it with a map and a list and invites player B with a link (only the hash of
 * the invitation token is stored). The map is copied in ({@code mapSnapshot}); the game itself is the event log.
 */
@Entity
@Table(name = "game_tables")
public class GameTable extends AbstractEntity {

    public enum Status { WAITING, SETUP, PLAYING, FINISHED }

    /** STANDARD: a map and lists chosen up front. SANDBOX: a free game built during play, solo possible. */
    public enum Mode { STANDARD, SANDBOX }

    /** LEGACY: the first engine (Java, {@code table.engine}); GAME: the game engine behind the rules service. */
    public enum Engine { LEGACY, GAME }

    /** Core Rules p.18: how much the players may pre-measure (enforced by the browser preview). */
    public enum MeasureMode { ASSISTED, STANDARD, REALISM }

    /** Who looks at the table. */
    public enum Role { PLAYER, JUDGE, OBSERVER, ADMIN, NONE }

    @Id
    private UUID id;

    @Column(name = "created_by", nullable = false)
    private UUID createdBy;

    @Column(name = "player_a", nullable = false)
    private UUID playerA;

    @Column(name = "player_b")
    private UUID playerB;

    @Column(name = "invite_hash", length = 64)
    private String inviteHash;

    @Column(nullable = false, length = 20)
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    private Status status;

    @Column(name = "map_name", nullable = false, length = 80)
    private String mapName;

    /** Quest (scenario) played, from content/eldfall-core.json; null = free game. */
    @Column(name = "quest_code", length = 60)
    private String questCode;

    @Column(name = "map_snapshot", nullable = false, columnDefinition = "text")
    private String mapSnapshot;

    @Column(name = "width_in", nullable = false)
    private double widthIn;

    @Column(name = "height_in", nullable = false)
    private double heightIn;

    @Column(name = "deployment_depth", nullable = false)
    private double deploymentDepth;

    @Column(nullable = false, length = 10)
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    private Mode mode = Mode.STANDARD;

    @Column(name = "deployment", nullable = false, length = 10)
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    private com.skirmishchronicle.table.engine.GameState.Deployment deployment =
            com.skirmishchronicle.table.engine.GameState.Deployment.STANDARD;

    /** A registered player invited by name (besides the link); cleared when someone takes the seat. */
    @Column(name = "invited_user_id")
    private UUID invitedUserId;

    @Column(name = "list_a", columnDefinition = "text")
    private String listA;

    @Column(name = "list_b", columnDefinition = "text")
    private String listB;

    @Column(name = "reported_game_id")
    private UUID reportedGameId;

    @Column(nullable = false, length = 10)
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    private Engine engine = Engine.LEGACY;

    /** GAME engine: the Scheme cards of both players as JSON ([hand, hand]); secret, never in the event log. */
    @Column(name = "scheme_hands", columnDefinition = "text")
    private String schemeHands;

    /** GAME engine: phase, round, Victory Points and winner after the last command, as JSON. */
    @Column(name = "game_summary", columnDefinition = "text")
    private String gameSummary;

    @Column(name = "faction_a", length = 40)
    private String factionA;

    @Column(name = "allied_a", length = 40)
    private String alliedA;

    @Column(name = "faction_b", length = 40)
    private String factionB;

    @Column(name = "allied_b", length = 40)
    private String alliedB;

    /** "2D": a WarBracket map drawn from above; "3D": a map of the game ({@code gameMap}) drawn with models. */
    @Column(name = "view_mode", nullable = false, length = 2)
    private String viewMode = "2D";

    /** 3D tables: id of the map of the game (frontend/src/lib/eld/maps.ts). */
    @Column(name = "game_map", length = 40)
    private String gameMap;

    @Column(name = "measure_mode", nullable = false, length = 10)
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    private MeasureMode measureMode = MeasureMode.ASSISTED;

    @Column(name = "judge_id")
    private UUID judgeId;

    @Column(name = "judge_invite_hash", length = 64)
    private String judgeInviteHash;

    @Column(name = "observers_allowed", nullable = false)
    private boolean observersAllowed;

    @Column(name = "watch_invite_hash", length = 64)
    private String watchInviteHash;

    /** A table of a tournament match (online round): the result of its game goes to that match. */
    @Column(name = "match_id")
    private UUID matchId;

    @Column(name = "match_reported", nullable = false)
    private boolean matchReported;

    /** After the game: the players who have confirmed the result at the table (A, B). */
    @Column(name = "result_ok_a", nullable = false)
    private boolean resultOkA;

    /** Who has agreed to remove the unfinished game (both have to; one player alone while the other seat is empty). */
    @Column(name = "delete_ok_a", nullable = false)
    private boolean deleteOkA;

    @Column(name = "delete_ok_b", nullable = false)
    private boolean deleteOkB;

    @Column(name = "result_ok_b", nullable = false)
    private boolean resultOkB;

    @Column(name = "next_seq", nullable = false)
    private long nextSeq = 1;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    private long version;

    protected GameTable() {
    }

    public GameTable(UUID createdBy, String mapName, String questCode, String mapSnapshot, double widthIn, double heightIn,
                     double deploymentDepth, String listA, String inviteHash, MeasureMode measureMode) {
        this(createdBy, mapName, questCode, mapSnapshot, widthIn, heightIn, deploymentDepth, null, listA, inviteHash, measureMode);
    }

    public GameTable(UUID createdBy, String mapName, String questCode, String mapSnapshot, double widthIn, double heightIn,
                     double deploymentDepth, com.skirmishchronicle.table.engine.GameState.Deployment deployment,
                     String listA, String inviteHash, MeasureMode measureMode) {
        if (deployment != null) {
            this.deployment = deployment;
        }
        this.measureMode = measureMode == null ? MeasureMode.ASSISTED : measureMode;
        this.questCode = questCode;
        this.id = UUID.randomUUID();
        this.createdBy = createdBy;
        this.playerA = createdBy;
        this.mapName = mapName;
        this.mapSnapshot = mapSnapshot;
        this.widthIn = widthIn;
        this.heightIn = heightIn;
        this.deploymentDepth = deploymentDepth;
        this.listA = listA;
        this.inviteHash = inviteHash;
        this.status = Status.WAITING;
        this.createdAt = Instant.now();
        this.updatedAt = createdAt;
    }

    /** The table of a tournament match. Set once, right after the table is created. */
    public void forMatch(UUID matchId) {
        this.matchId = matchId;
    }

    public UUID getMatchId() {
        return matchId;
    }

    /** The result of the game has been written to the match. */
    public boolean isMatchReported() {
        return matchReported;
    }

    public void matchReported() {
        this.matchReported = true;
        touch();
    }

    /** Player B takes the seat; the invitation is used up. */
    public void join(UUID playerB, String listB) {
        this.playerB = playerB;
        this.listB = listB;
        this.inviteHash = null;
        this.invitedUserId = null;
        if (this.status == Status.WAITING) {
            this.status = Status.SETUP; // a free game may already be under way
        }
        touch();
    }

    /** A new player invitation (only while the second seat is free); the old link stops working. */
    public void newPlayerInvite(String hash) {
        this.inviteHash = hash;
        touch();
    }

    public void newJudgeInvite(String hash) {
        this.judgeInviteHash = hash;
        touch();
    }

    /** The judge takes the seat; the judge invitation is used up. */
    public void judgeJoined(UUID judge) {
        this.judgeId = judge;
        this.judgeInviteHash = null;
        touch();
    }

    /** Observers on: a watch link (hash) is set. Off: no link. */
    public void observers(boolean allowed, String watchHash) {
        this.observersAllowed = allowed;
        this.watchInviteHash = allowed ? watchHash : null;
        touch();
    }

    /** Plays by the game engine (rules service). Set once, right after the table is created. */
    public void useGameEngine() {
        this.engine = Engine.GAME;
    }

    /**
     * A table on a map of the game (built-in or made by an admin). {@code threeD}: every player may look at it in 3D
     * or in 2D; otherwise it is the 2D version of that map only. Set once, right after the table is created.
     */
    public void useGameMap(String gameMap, boolean threeD) {
        this.viewMode = threeD ? "3D" : "2D";
        this.gameMap = gameMap;
    }

    /** The name of the map as the rules service knows it (3D tables). */
    public void mapNamed(String mapName) {
        this.mapName = mapName;
    }

    public String getViewMode() {
        return viewMode;
    }

    public String getGameMap() {
        return gameMap;
    }

    public boolean isGame() {
        return engine == Engine.GAME;
    }

    public Engine getEngine() {
        return engine;
    }

    public String getSchemeHands() {
        return schemeHands;
    }

    public String getGameSummary() {
        return gameSummary;
    }

    /** After a command of the game engine: the hands (null = unchanged) and the summary. */
    public void gameAdvanced(String schemeHands, String gameSummary) {
        if (schemeHands != null) {
            this.schemeHands = schemeHands;
        }
        this.gameSummary = gameSummary;
        touch();
    }

    /** The faction of a side's list (GAME engine), for the result report. */
    public void faction(int side, String faction, String allied) {
        if (side == 0) {
            this.factionA = faction;
            this.alliedA = allied;
        } else {
            this.factionB = faction;
            this.alliedB = allied;
        }
    }

    public String getFaction(int side) {
        return side == 0 ? factionA : factionB;
    }

    public String getAllied(int side) {
        return side == 0 ? alliedA : alliedB;
    }

    /** The sequence number of the last stored event (0: none yet). */
    public long lastSeq() {
        return nextSeq - 1;
    }

    /** Hands out {@code count} sequence numbers and returns the first. */
    public long takeSeq(int count) {
        long first = nextSeq;
        nextSeq += count;
        touch();
        return first;
    }

    public void setStatus(Status status) {
        this.status = status;
        touch();
    }

    private void touch() {
        this.updatedAt = Instant.now();
    }

    /** 0 for player A, 1 for player B, -1 for anybody else. */
    public int sideOf(UUID userId) {
        if (userId == null) {
            return -1;
        }
        if (userId.equals(playerA)) {
            return 0;
        }
        return userId.equals(playerB) ? 1 : -1;
    }

    public boolean isCreator(UUID userId) {
        return createdBy.equals(userId);
    }

    public boolean isJudge(UUID userId) {
        return userId != null && userId.equals(judgeId);
    }

    public MeasureMode getMeasureMode() {
        return measureMode;
    }

    public UUID getJudgeId() {
        return judgeId;
    }

    public String getJudgeInviteHash() {
        return judgeInviteHash;
    }

    public boolean isObserversAllowed() {
        return observersAllowed;
    }

    public String getWatchInviteHash() {
        return watchInviteHash;
    }

    @Override
    public UUID getId() {
        return id;
    }

    public UUID getPlayerA() {
        return playerA;
    }

    public UUID getPlayerB() {
        return playerB;
    }

    public String getInviteHash() {
        return inviteHash;
    }

    public Status getStatus() {
        return status;
    }

    public String getMapName() {
        return mapName;
    }

    public UUID getReportedGameId() {
        return reportedGameId;
    }

    /** A player agrees to remove the unfinished game, or takes that back. */
    public void deleteAsked(int side, boolean agree) {
        if (side == 0) {
            this.deleteOkA = agree;
        } else {
            this.deleteOkB = agree;
        }
        // not an activity on the table: the day of the last move stays what it was
    }

    public boolean isDeleteOk(int side) {
        return side == 0 ? deleteOkA : deleteOkB;
    }

    /** A player confirms the result of the finished game. */
    public void confirmResult(int side) {
        if (side == 0) {
            this.resultOkA = true;
        } else {
            this.resultOkB = true;
        }
        touch();
    }

    public boolean isResultOk(int side) {
        return side == 0 ? resultOkA : resultOkB;
    }

    /** Something changed on the table after the game: what was confirmed is no longer the result. */
    public void resultChanged() {
        if (resultOkA || resultOkB) {
            this.resultOkA = false;
            this.resultOkB = false;
            touch();
        }
    }

    public void reported(UUID gameId) {
        this.reportedGameId = gameId;
        touch();
    }

    public String getQuestCode() {
        return questCode;
    }

    public String getMapSnapshot() {
        return mapSnapshot;
    }

    public double getWidthIn() {
        return widthIn;
    }

    public double getHeightIn() {
        return heightIn;
    }

    public Mode getMode() {
        return mode;
    }

    public boolean isSandbox() {
        return mode == Mode.SANDBOX;
    }

    /** Turns a new table into a free game: it can start at once (the creator may play both sides). */
    public void makeSandbox() {
        this.mode = Mode.SANDBOX;
        this.status = Status.SETUP;
    }

    public UUID getInvitedUserId() {
        return invitedUserId;
    }

    /** Invites a registered player by name (null withdraws the invitation). */
    public void inviteUser(UUID userId) {
        this.invitedUserId = userId;
        touch();
    }

    public com.skirmishchronicle.table.engine.GameState.Deployment getDeployment() {
        return deployment;
    }

    public double getDeploymentDepth() {
        return deploymentDepth;
    }

    public String getListA() {
        return listA;
    }

    public String getListB() {
        return listB;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
