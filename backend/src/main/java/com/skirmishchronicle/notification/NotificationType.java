package com.skirmishchronicle.notification;

/** Kinds of notifications; the client translates {@code notifications.types.<TYPE>} with the params. */
public enum NotificationType {
    // tournament
    ROUND_STARTED,
    TIME_UP,
    RESULT_TO_CONFIRM,
    RESULT_RECORDED,
    RESULT_SET_BY_ORGANIZER,
    // registration & lists
    CHALLENGE_RECEIVED,
    LIST_STATUS_CHANGED,
    /** An erratum (changed point costs) made the player's list illegal. */
    LIST_FLAGGED_BY_ERRATA,
    PROMOTED_FROM_WAITLIST,
    TEAM_INVITATION,
    LINEUP_REQUIRED,
    // own games & leagues
    GAME_STARTED,
    GAME_TO_CONFIRM,
    GAME_CONFIRMED,
    GAME_REJECTED,
    TABLE_INVITATION,
    /** The other player asks to remove the unfinished online game. */
    TABLE_DELETE_ASKED,
    // players' teams
    CLUB_INVITATION,
    CLUB_REQUEST,
    CLUB_DECISION,
    LEAGUE_SUBMISSION,
    LEAGUE_DECISION,
    // organizer
    NEW_REGISTRATION,
    RESULT_DISPUTED,
    WARBAND_SUBMITTED,
    /** An erratum made some lists of the organizer's tournament illegal. */
    LISTS_FLAGGED_BY_ERRATA,
    JUDGE_CALL,
    // feedback
    /** To the admins: a tester sent a report. */
    FEEDBACK_NEW,
    /** To the reporter: the status changed or the admin answered. */
    FEEDBACK_UPDATED
}
