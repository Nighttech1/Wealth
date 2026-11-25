-- Built-in categories retain their IDs. Store only additions and renamed labels.
CREATE TABLE IF NOT EXISTS public.owner_budget_categories (
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    line_id text NOT NULL CHECK (length(line_id) BETWEEN 1 AND 64),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    flow text NOT NULL CHECK (flow IN ('income', 'expense')),
    PRIMARY KEY (user_id, line_id)
);
