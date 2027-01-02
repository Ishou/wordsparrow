-- The reference to session_secrets locks that table: better fail and try again than keep its writers waiting (ADR-0134).
SET LOCAL lock_timeout = '3s';

CREATE TABLE friend_groups (
    id    UUID  PRIMARY KEY,
    code  TEXT  NOT NULL UNIQUE,
    name  TEXT  NOT NULL
);

CREATE TABLE friend_group_members (
    id          UUID         PRIMARY KEY,
    group_id    UUID         NOT NULL REFERENCES friend_groups (id) ON DELETE CASCADE,
    user_id     UUID         NULL,
    -- No cascade: the proof of a guest cannot be forgotten while a group relies on it (ADR-0140).
    session_id  UUID         NULL REFERENCES session_secrets (session_id),
    pseudonym   TEXT         NOT NULL,
    joined_at   TIMESTAMPTZ  NOT NULL,
    seen_on     DATE         NOT NULL,
    is_creator  BOOLEAN      NOT NULL,
    UNIQUE (group_id, user_id),
    UNIQUE (group_id, session_id),
    CHECK ((user_id IS NULL) <> (session_id IS NULL)),
    CHECK (NOT is_creator OR user_id IS NOT NULL)
);

CREATE UNIQUE INDEX friend_group_members_creator_idx ON friend_group_members (group_id) WHERE is_creator;
CREATE INDEX friend_group_members_user_idx ON friend_group_members (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX friend_group_members_session_idx ON friend_group_members (session_id) WHERE session_id IS NOT NULL;

CREATE TABLE friend_group_finishes (
    member_id  UUID     NOT NULL REFERENCES friend_group_members (id) ON DELETE CASCADE,
    day        DATE     NOT NULL,
    seconds    INTEGER  NULL CHECK (seconds > 0),
    PRIMARY KEY (member_id, day)
);
