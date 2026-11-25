CREATE TABLE IF NOT EXISTS public.wealth_forecasts (
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    terms jsonb NOT NULL,
    snapshot jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, id)
);
