-- Open reports on player-made grids (ADR-0132): one line per reason, and nothing about who reported.
CREATE TABLE authored_puzzle_reports (
    puzzle_id         UUID        NOT NULL REFERENCES authored_puzzles (puzzle_id) ON DELETE CASCADE,
    reason            TEXT        NOT NULL,
    report_count      INT         NOT NULL,
    last_reported_at  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (puzzle_id, reason),
    CONSTRAINT authored_puzzle_reports_reason CHECK (reason IN ('insult', 'private_person', 'sexual_or_violent', 'other'))
);
