-- An unfinished game is removed when both players agree (one player alone while the other seat is empty).
-- Who has agreed so far:
ALTER TABLE game_tables ADD COLUMN delete_ok_a BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE game_tables ADD COLUMN delete_ok_b BOOLEAN NOT NULL DEFAULT FALSE;
-- The nightly clean-up looks for unfinished tables nothing has happened on for 14 days.
CREATE INDEX ix_game_tables_updated ON game_tables (updated_at);
