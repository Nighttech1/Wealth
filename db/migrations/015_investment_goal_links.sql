CREATE TABLE IF NOT EXISTS wealth_broker_goals (
  user_id uuid NOT NULL, purpose text NOT NULL CHECK (purpose IN ('mortgage','car')),
  account_id text NOT NULL,
  PRIMARY KEY(user_id,purpose),
  UNIQUE(user_id,account_id),
  FOREIGN KEY(user_id,account_id) REFERENCES tinvest_accounts ON DELETE CASCADE
);
