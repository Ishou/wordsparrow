-- Deleted accounts that no game may name again, kept for the time that a request already under way can last.
CREATE TABLE refused_accounts (
    user_id     UUID        PRIMARY KEY,
    refused_at  TIMESTAMPTZ NOT NULL
);
