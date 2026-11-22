CREATE TABLE IF NOT EXISTS public.sms_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  pairing_hash text UNIQUE, expires_at timestamptz NOT NULL,
  token_hash text UNIQUE, last_seen timestamptz
);
CREATE TABLE IF NOT EXISTS public.sms_events (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  event_id uuid NOT NULL, bank text NOT NULL, received_at timestamptz NOT NULL,
  kopecks bigint NOT NULL CHECK (kopecks <> 0),
  PRIMARY KEY(user_id,event_id)
);
