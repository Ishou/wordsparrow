-- The name an author gives to their grid (ADR-0132); it belongs to the text, so an erased row cannot keep it.
ALTER TABLE authored_puzzles
    ADD COLUMN name TEXT,
    ADD CONSTRAINT authored_puzzles_name_until_erased CHECK (name IS NULL OR erased_at IS NULL);
