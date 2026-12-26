-- Serves the list of a user's progress changes, oldest first (ADR-0126).

CREATE INDEX puzzle_progress_changes_idx ON puzzle_progress (user_id, updated_at, puzzle_id);
