-- Снимок ключей finance-* из браузера для синхронизации между устройствами.

CREATE TABLE IF NOT EXISTS public.user_app_state (
  user_id uuid PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_app_state_updated_at_idx
  ON public.user_app_state (updated_at DESC);
