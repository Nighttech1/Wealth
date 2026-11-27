CREATE TABLE IF NOT EXISTS director_period_values (
    user_id uuid NOT NULL,
    scope text NOT NULL,
    target text NOT NULL,
    month date NOT NULL,
    metric text NOT NULL,
    amount numeric(16,2) NOT NULL,
    confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (user_id, scope, target, month, metric)
);
CREATE TABLE IF NOT EXISTS director_value_receipts (
    user_id uuid NOT NULL,
    event_id uuid NOT NULL,
    command text NOT NULL,
    PRIMARY KEY (user_id, event_id)
);
ALTER TABLE director_period_values ADD COLUMN IF NOT EXISTS confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp();
