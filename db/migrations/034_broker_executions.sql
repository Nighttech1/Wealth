-- NULL identifies a legacy journal row that has not yet received execution details.
ALTER TABLE tinvest_movements ADD COLUMN IF NOT EXISTS execution jsonb;
