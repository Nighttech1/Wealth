ALTER TABLE tinvest_accounts ADD COLUMN IF NOT EXISTS account_type text;
ALTER TABLE sms_events ADD COLUMN IF NOT EXISTS card_suffix text;
ALTER TABLE sms_events ADD COLUMN IF NOT EXISTS balance_kopecks bigint;
CREATE TABLE IF NOT EXISTS wealth_source_links (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  source_id text NOT NULL,
  asset_id text NOT NULL,
  PRIMARY KEY(user_id,source_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS wealth_source_asset ON wealth_source_links(user_id,asset_id)
  WHERE asset_id NOT IN ('@separate','@skip');
CREATE TABLE IF NOT EXISTS wealth_broker_daily (
  user_id uuid NOT NULL, account_id text NOT NULL, day date NOT NULL,
  amount numeric NOT NULL, currency text NOT NULL, observed_at timestamptz NOT NULL,
  PRIMARY KEY(user_id,account_id,day),
  FOREIGN KEY(user_id,account_id) REFERENCES tinvest_accounts ON DELETE CASCADE
);
UPDATE tinvest_connections SET next_sync=now();
