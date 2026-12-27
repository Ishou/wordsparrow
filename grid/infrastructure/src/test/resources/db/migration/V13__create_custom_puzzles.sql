-- Owner and rules of a subscriber's custom grid (ADR-0128); a puzzle without a row here is a daily or multiplayer grid.
CREATE TABLE custom_puzzles (
    puzzle_id      UUID    PRIMARY KEY REFERENCES puzzles(puzzle_id) ON DELETE CASCADE,
    owner_id       UUID    NOT NULL,
    confirm_words  BOOLEAN NOT NULL
);

CREATE INDEX custom_puzzles_owner_id_idx ON custom_puzzles (owner_id);
