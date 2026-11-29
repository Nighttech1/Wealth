ALTER TABLE public.sms_events
    ADD COLUMN IF NOT EXISTS counterparty_kind text,
    ADD COLUMN IF NOT EXISTS counterparty text,
    ADD COLUMN IF NOT EXISTS counterparty_key text,
    ADD COLUMN IF NOT EXISTS parser_own_transfer boolean NOT NULL DEFAULT false;

UPDATE public.sms_events SET parser_own_transfer=true
WHERE parser_key IS NULL AND budget_line_id='own-transfer' AND NOT category_locked;

CREATE TABLE IF NOT EXISTS public.sms_counterparty_rules (
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    bank text NOT NULL CHECK (bank IN ('vtb','tbank')),
    direction text NOT NULL CHECK (direction IN ('incoming','outgoing')),
    counterparty_kind text NOT NULL CHECK (counterparty_kind IN ('merchant','person','organization')),
    counterparty_key text NOT NULL CHECK (length(counterparty_key) BETWEEN 2 AND 160),
    line_id text NOT NULL,
    PRIMARY KEY (user_id,bank,direction,counterparty_kind,counterparty_key)
);

CREATE INDEX IF NOT EXISTS sms_events_counterparty_lookup
ON public.sms_events(user_id,bank,counterparty_kind,counterparty_key,(kopecks > 0))
WHERE counterparty_key IS NOT NULL;
