-- Stored size of each grid's progress, for the per-account cap (ADR-0126). Nullable: pods older than this migration still write rows without it.

ALTER TABLE puzzle_progress ADD COLUMN payload_bytes INTEGER;
UPDATE puzzle_progress SET payload_bytes = octet_length(payload::text);
