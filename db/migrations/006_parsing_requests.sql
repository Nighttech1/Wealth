-- Заявки на внесение изменений (парсинг банков → превью → апрув).

CREATE TABLE IF NOT EXISTS public.parsing_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  source text NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  raw_lake_id uuid REFERENCES public.raw_data_lake (id) ON DELETE SET NULL,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE INDEX IF NOT EXISTS parsing_requests_user_status_idx
  ON public.parsing_requests (user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.parsing_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.parsing_requests (id) ON DELETE CASCADE,
  external_id text,
  occurred_at timestamptz NOT NULL,
  amount numeric(20, 4) NOT NULL,
  currency text NOT NULL DEFAULT 'RUB',
  raw_category text,
  mapped_category text,
  mapped_budget_line_id text,
  budget_fiscal_year int,
  budget_month_index int,
  budget_month_name text,
  merchant text,
  description text,
  item_status text NOT NULL DEFAULT 'new'
    CHECK (item_status IN ('new', 'duplicate', 'skipped')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS parsing_request_items_request_idx
  ON public.parsing_request_items (request_id);
