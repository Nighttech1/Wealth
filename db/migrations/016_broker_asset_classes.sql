ALTER TABLE tinvest_accounts ADD COLUMN IF NOT EXISTS asset_classes jsonb NOT NULL DEFAULT '{}';
