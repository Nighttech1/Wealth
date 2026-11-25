-- Keep an existing manual asset link when retiring the account-number alias.
-- A skip flag on the duplicate alone must not hide the actual card account.
UPDATE public.wealth_source_links AS alias
SET source_id = 'vtb:2674'
WHERE source_id = 'vtb:1646' AND asset_id <> '@skip'
  AND NOT EXISTS (
    SELECT 1 FROM public.wealth_source_links AS card
    WHERE card.user_id = alias.user_id AND card.source_id = 'vtb:2674'
  );
DELETE FROM public.wealth_source_links WHERE source_id = 'vtb:1646';
