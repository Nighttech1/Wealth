-- Finance: PostgreSQL на своём сервере (без Supabase).
-- Разграничение доступа к строкам — в приложении (FastAPI) по user_id; RLS не используется.
-- Применение: см. scripts/apply_migrations.py и docker-compose (initdb).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('real_estate', 'securities', 'vehicle', 'other')),
  name text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assets_user_id_idx ON public.assets (user_id);

CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  asset_id uuid REFERENCES public.assets (id) ON DELETE SET NULL,
  external_id text,
  amount numeric(20, 4) NOT NULL,
  currency text NOT NULL DEFAULT 'RUB',
  category text,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transactions_external_unique UNIQUE (user_id, external_id)
);

CREATE INDEX IF NOT EXISTS transactions_user_occurred_idx
  ON public.transactions (user_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.portfolio_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  as_of date NOT NULL,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, as_of)
);

CREATE INDEX IF NOT EXISTS portfolio_history_user_idx ON public.portfolio_history (user_id, as_of DESC);

CREATE TABLE IF NOT EXISTS public.raw_data_lake (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  source text NOT NULL,
  payload jsonb NOT NULL,
  ingested_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS raw_data_lake_user_idx ON public.raw_data_lake (user_id, ingested_at DESC);
