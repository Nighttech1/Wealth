-- The account and cash evidence are committed by the same broker transaction.
ALTER TABLE tinvest_accounts ADD COLUMN IF NOT EXISTS cash_availability jsonb;
ALTER TABLE wealth_monthly_trade_plan ADD COLUMN IF NOT EXISTS reserve_id uuid DEFAULT gen_random_uuid();
ALTER TABLE wealth_monthly_trade_plan ADD COLUMN IF NOT EXISTS reserve_account text;
ALTER TABLE wealth_monthly_trade_plan ADD COLUMN IF NOT EXISTS broker_order_id text;
CREATE UNIQUE INDEX IF NOT EXISTS wealth_plan_order_once ON wealth_monthly_trade_plan
    (user_id,reserve_account,broker_order_id) WHERE broker_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS wealth_plan_reserve_once ON wealth_monthly_trade_plan(reserve_id);
INSERT INTO wealth_balance_read_revisions VALUES ('wealth_monthly_trade_plan',txid_current()) ON CONFLICT DO NOTHING;
DROP TRIGGER IF EXISTS wealth_balance_changed ON wealth_monthly_trade_plan;
CREATE TRIGGER wealth_balance_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON wealth_monthly_trade_plan
    FOR EACH STATEMENT EXECUTE FUNCTION mark_wealth_balance_input_changed();
UPDATE tinvest_connections SET next_sync=now() WHERE error IS NULL;
