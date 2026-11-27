ALTER TABLE tinvest_accounts ADD COLUMN IF NOT EXISTS income_since date;
ALTER TABLE tinvest_movements ADD COLUMN IF NOT EXISTS instrument_key text;
ALTER TABLE wealth_broker_daily ADD COLUMN IF NOT EXISTS positions jsonb;
UPDATE tinvest_connections SET next_sync=now();
