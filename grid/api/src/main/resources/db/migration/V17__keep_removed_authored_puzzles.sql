-- Texts of the grids the maintainer removed (ADR-0132 §4), apart from `authored_puzzles` so that no route open to players can read them.
CREATE TABLE removed_authored_puzzles (
    puzzle_id    UUID        PRIMARY KEY REFERENCES authored_puzzles (puzzle_id) ON DELETE CASCADE,
    author_name  TEXT        NOT NULL,
    name         TEXT,
    entries      JSONB       NOT NULL,
    payload      JSONB       NOT NULL,
    removed_at   TIMESTAMPTZ NOT NULL
);
