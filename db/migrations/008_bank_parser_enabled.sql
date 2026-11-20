-- Временное отключение приёма данных с банковских сайтов (Tampermonkey / ingest).

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS bank_parser_enabled boolean NOT NULL DEFAULT true;
