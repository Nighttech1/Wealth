CREATE TABLE IF NOT EXISTS wealth_sync_schedule (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    interval_minutes integer NOT NULL DEFAULT 60 CHECK (interval_minutes BETWEEN 15 AND 1440),
    next_sync timestamptz NOT NULL DEFAULT now(),
    last_success timestamptz,
    last_attempt timestamptz,
    error text
);
INSERT INTO wealth_sync_schedule(user_id) SELECT id FROM users ON CONFLICT DO NOTHING;
