ALTER TABLE tinvest_accounts ADD COLUMN IF NOT EXISTS positions jsonb NOT NULL DEFAULT '[]'::jsonb;
UPDATE tinvest_connections SET next_sync=now();
