-- Маппинг сырых категорий банков на внутренние категории приложения (этап 6, ВТБ).

CREATE TABLE IF NOT EXISTS public.bank_category_mapping (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  bank_key text NOT NULL,
  raw_bank_category text NOT NULL,
  internal_category_id uuid REFERENCES public.asset_categories (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bank_category_mapping_unique UNIQUE (user_id, bank_key, raw_bank_category)
);

CREATE INDEX IF NOT EXISTS bank_category_mapping_user_bank_idx
  ON public.bank_category_mapping (user_id, bank_key);

COMMENT ON TABLE public.bank_category_mapping IS
  'Сопоставление категорий банка (ВТБ и др.) с внутренними категориями пользователя';
COMMENT ON COLUMN public.bank_category_mapping.bank_key IS 'Ключ банка: vtb, tbank, …';
COMMENT ON COLUMN public.bank_category_mapping.raw_bank_category IS 'Категория как пришла из банка';
COMMENT ON COLUMN public.bank_category_mapping.internal_category_id IS
  'Привязка к asset_categories; NULL — неразмечено, транзакции идут в «Неразмеченное»';
