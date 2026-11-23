CREATE EXTENSION IF NOT EXISTS pgcrypto;
ALTER TABLE sms_events ADD COLUMN IF NOT EXISTS budget_line_id text;
CREATE TABLE IF NOT EXISTS tinvest_connections (
    user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    token_cipher bytea NOT NULL,
    next_sync timestamptz NOT NULL DEFAULT now(),
    last_sync timestamptz, error text
);
CREATE TABLE IF NOT EXISTS tinvest_accounts (
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    active boolean NOT NULL DEFAULT true, synced_at timestamptz NOT NULL DEFAULT now(),
    account_id text NOT NULL, name text NOT NULL, total numeric NOT NULL, currency text NOT NULL,
    PRIMARY KEY(user_id, account_id)
);
CREATE TABLE IF NOT EXISTS tinvest_movements (
    user_id uuid NOT NULL, account_id text NOT NULL, operation_id text NOT NULL,
    occurred_at timestamptz NOT NULL, operation_type text NOT NULL, name text NOT NULL,
    ticker text NOT NULL, amount numeric, currency text,
    PRIMARY KEY(user_id, account_id, operation_id),
    FOREIGN KEY(user_id,account_id) REFERENCES tinvest_accounts ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tinvest_history_idx ON tinvest_movements(user_id,occurred_at DESC);
