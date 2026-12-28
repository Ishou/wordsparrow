-- SHA-256 of the secret each guest browser sends with its session id.
CREATE TABLE session_secrets (
    session_id   UUID        PRIMARY KEY,
    secret_hash  TEXT        NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
