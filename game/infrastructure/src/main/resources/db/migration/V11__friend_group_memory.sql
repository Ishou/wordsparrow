-- Better fail and try again than keep the readers of the groups waiting (ADR-0134).
SET LOCAL lock_timeout = '3s';

-- What a group remembers of itself, and never of one member (ADR-0140, amendment 2027-01-02).
ALTER TABLE friend_groups
    ADD COLUMN minis_finished  INTEGER  NOT NULL DEFAULT 0 CHECK (minis_finished >= 0),
    ADD COLUMN last_day        DATE     NULL,
    ADD COLUMN run             INTEGER  NOT NULL DEFAULT 0 CHECK (run >= 0),
    ADD COLUMN run_before_gap  INTEGER  NOT NULL DEFAULT 0 CHECK (run_before_gap >= 0);
