CREATE TABLE IF NOT EXISTS wealth_sessions (
 digest text PRIMARY KEY,
 purpose text NOT NULL CHECK(purpose IN ('director','browser','setup')),
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS wealth_login (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 salt bytea NOT NULL, verifier bytea NOT NULL
);
