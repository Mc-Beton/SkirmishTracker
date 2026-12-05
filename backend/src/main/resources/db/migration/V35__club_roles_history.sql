-- Teams: ranks and the history of membership.
-- role: what a member may do. The owner is clubs.owner_id; an OFFICER may invite players and answer requests;
-- title: a free label the owner gives a member ("Quartermaster"), shown next to their name, with no rights.
ALTER TABLE club_members ADD COLUMN role VARCHAR(10) NOT NULL DEFAULT 'MEMBER';
ALTER TABLE club_members ADD COLUMN title VARCHAR(40);
ALTER TABLE club_members ADD CONSTRAINT ck_club_member_role CHECK (role IN ('MEMBER', 'OFFICER'));

-- Who was in a team and when: a team's achievements count what its members did while they were members.
-- A player who leaves keeps their row (left_at set); the rows go with the team when it is dissolved.
CREATE TABLE club_history (
    club_id   UUID        NOT NULL REFERENCES clubs (id) ON DELETE CASCADE,
    user_id   UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL,
    left_at   TIMESTAMPTZ,
    PRIMARY KEY (club_id, user_id, joined_at)
);
CREATE INDEX ix_club_history_user ON club_history (user_id);

INSERT INTO club_history (club_id, user_id, joined_at)
SELECT club_id, user_id, joined_at FROM club_members;
