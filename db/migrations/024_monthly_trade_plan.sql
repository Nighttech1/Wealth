CREATE TABLE IF NOT EXISTS wealth_monthly_trade_plan (
    user_id uuid NOT NULL,
    month date NOT NULL,
    side text NOT NULL CHECK (side IN ('покупка','продажа')),
    asset_key text NOT NULL,
    name text NOT NULL,
    amount numeric(16,2) NOT NULL CHECK (amount>0),
    PRIMARY KEY (user_id,month,side,asset_key)
);
