-- A lobby is a shared game or a race between friends (ADR-0133). Additive: the previous version ignores both.
ALTER TABLE lobbies ADD COLUMN mode TEXT NOT NULL DEFAULT 'TOGETHER' CHECK (mode IN ('TOGETHER', 'RACE'));

-- Outside the lobby's own tables, so that nothing built from a lobby carries these letters.
CREATE TABLE race_grids (
    lobby_id     TEXT         NOT NULL REFERENCES lobbies(id) ON DELETE CASCADE,
    puzzle_id    UUID         NOT NULL,
    session_id   UUID         NOT NULL,
    user_id      UUID         NULL,
    player_id    UUID         NOT NULL GENERATED ALWAYS AS (COALESCE(user_id, session_id)) STORED,
    pseudonym    TEXT         NOT NULL,
    seat         INTEGER      NOT NULL CHECK (seat BETWEEN 0 AND 7),
    joined_at    TIMESTAMPTZ  NOT NULL,
    letters      JSONB        NOT NULL,
    rank         INTEGER      NULL CHECK (rank >= 1),
    finished_at  TIMESTAMPTZ  NULL,
    PRIMARY KEY (lobby_id, puzzle_id, player_id),
    CHECK ((rank IS NULL) = (finished_at IS NULL))
);

-- A player who has left has no seat: signing in or out and erasing find their grid by itself.
CREATE INDEX race_grids_session_idx ON race_grids (session_id);
CREATE INDEX race_grids_user_idx ON race_grids (user_id) WHERE user_id IS NOT NULL;
