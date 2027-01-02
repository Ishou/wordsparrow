-- The day of a small daily, beside puzzle_date (ADR-0139).
ALTER TABLE puzzles
    ADD COLUMN small_daily_date DATE,
    ADD CONSTRAINT puzzles_one_daily_date CHECK (puzzle_date IS NULL OR small_daily_date IS NULL);

CREATE INDEX idx_puzzles_small_daily_date_created ON puzzles (small_daily_date, created_at DESC);
