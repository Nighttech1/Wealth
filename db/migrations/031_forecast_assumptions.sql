CREATE TABLE IF NOT EXISTS public.wealth_forecast_assumptions (
    user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    rates jsonb NOT NULL DEFAULT '{}',
    budget_id text NOT NULL DEFAULT 'budget'
);
