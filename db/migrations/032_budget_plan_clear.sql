-- A deliberately cleared plan must override a value in an older browser snapshot.
ALTER TABLE director_period_values ADD COLUMN IF NOT EXISTS cleared boolean NOT NULL DEFAULT false;
