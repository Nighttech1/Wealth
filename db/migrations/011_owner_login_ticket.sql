ALTER TABLE wealth_sessions DROP CONSTRAINT IF EXISTS wealth_sessions_purpose_check;
ALTER TABLE wealth_sessions ADD CONSTRAINT wealth_sessions_purpose_check
    CHECK (purpose IN ('director', 'browser', 'setup', 'ticket'));
