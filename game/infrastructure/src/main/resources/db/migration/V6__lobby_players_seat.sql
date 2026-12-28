-- Nullable: the previous version still inserts without it while both run.
ALTER TABLE lobby_players ADD COLUMN seat INTEGER CHECK (seat BETWEEN 0 AND 7);

UPDATE lobby_players lp
SET seat = numbered.seat
FROM (
    SELECT lobby_id, session_id,
           row_number() OVER (PARTITION BY lobby_id ORDER BY joined_at, session_id) - 1 AS seat
    FROM lobby_players
) numbered
WHERE lp.lobby_id = numbered.lobby_id
  AND lp.session_id = numbered.session_id;
