ALTER TABLE owner_budget_categories ADD COLUMN IF NOT EXISTS parent_id text;
ALTER TABLE sms_events ADD COLUMN IF NOT EXISTS parser_key text;
-- A legacy assignment may have been made by the owner. Preserve it during replay.
ALTER TABLE sms_events ADD COLUMN IF NOT EXISTS category_locked boolean NOT NULL DEFAULT false;
UPDATE sms_events SET category_locked=true WHERE parser_key IS NULL AND budget_line_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sms_events_rule_lookup ON sms_events(user_id,bank,parser_key)
    WHERE NOT category_locked;
