ALTER TABLE tinvest_accounts ADD COLUMN IF NOT EXISTS cash_history_complete boolean NOT NULL DEFAULT false;
ALTER TABLE tinvest_accounts ADD COLUMN IF NOT EXISTS cash_history_before timestamptz;
ALTER TABLE tinvest_movements ADD COLUMN IF NOT EXISTS fx_unit text;
ALTER TABLE tinvest_movements ADD COLUMN IF NOT EXISTS fx_quantity numeric;
CREATE TABLE IF NOT EXISTS wealth_historical_fx (
    requested_day date PRIMARY KEY,
    effective_day date NOT NULL CHECK (effective_day <= requested_day),
    rates jsonb NOT NULL
);
UPDATE tinvest_connections SET next_sync=now();
