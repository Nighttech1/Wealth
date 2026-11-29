CREATE TABLE IF NOT EXISTS deleted_budget_categories (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    line_id text NOT NULL,
    flow text NOT NULL CHECK (flow IN ('income','expense')),
    PRIMARY KEY (user_id, line_id)
);
