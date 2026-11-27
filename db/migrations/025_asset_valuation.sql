CREATE TABLE IF NOT EXISTS wealth_exchange_rates (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    effective_date date NOT NULL,
    rates jsonb NOT NULL,
    checked_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS wealth_valuation_preferences (
    user_id uuid PRIMARY KEY,
    currency text NOT NULL
);

-- Re-read the historical interval once to include separately booked income taxes.
UPDATE tinvest_accounts SET income_since=NULL;
UPDATE tinvest_connections SET next_sync=now();
