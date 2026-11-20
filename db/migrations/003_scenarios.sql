-- Этап 5: динамические сценарии (Rolling Forecast overlay)

CREATE TABLE IF NOT EXISTS public.scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  rules_payload jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scenarios_user_id_idx ON public.scenarios (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS scenarios_one_active_per_user_idx
  ON public.scenarios (user_id)
  WHERE is_active = true;
