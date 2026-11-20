-- Маппинг банков → строки бюджета (доходы/расходы), не категории активов.

ALTER TABLE public.bank_category_mapping
  ADD COLUMN IF NOT EXISTS internal_budget_line_id text;

ALTER TABLE public.bank_category_mapping
  DROP CONSTRAINT IF EXISTS bank_category_mapping_internal_category_id_fkey;

COMMENT ON COLUMN public.bank_category_mapping.internal_budget_line_id IS
  'ID строки бюджета (food, restaurants, income-gip, …) из каталога budget_categories_catalog';

COMMENT ON COLUMN public.bank_category_mapping.internal_category_id IS
  'Устарело: ранее ссылка на asset_categories; используйте internal_budget_line_id';
