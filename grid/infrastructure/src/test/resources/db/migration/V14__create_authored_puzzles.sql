-- Grids made from a player's own words (ADR-0132), apart from `puzzles` so that corpus maintenance, which rewrites and deletes rows there, never meets them.
CREATE TABLE authored_puzzles (
    puzzle_id           UUID        PRIMARY KEY,
    owner_id            UUID        NOT NULL,
    author_name         TEXT,
    entries             JSONB,
    payload             JSONB,
    width               INT         NOT NULL,
    height              INT         NOT NULL,
    total_letter_cells  INT         NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL,
    erased_at           TIMESTAMPTZ,
    CONSTRAINT authored_puzzles_text_until_erased CHECK (
        (erased_at IS NULL AND num_nonnulls(author_name, entries, payload) = 3)
        OR (erased_at IS NOT NULL AND num_nonnulls(author_name, entries, payload) = 0)
    )
);

CREATE INDEX authored_puzzles_owner_created_idx ON authored_puzzles (owner_id, created_at DESC);

-- /verify serves these grids too, and their ids are not in `puzzles`; rows left behind by a deleted puzzle go with the 90-day retention.
ALTER TABLE puzzle_verify_usage DROP CONSTRAINT puzzle_verify_usage_puzzle_id_fkey;
