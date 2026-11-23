-- Run on the restored database. Monetary values stay in the owner's private backup.
WITH stores AS (
  SELECT user_id, (state->'keys'->>'finance-budget-store')::jsonb AS budget
  FROM user_app_state
), lines AS (
  SELECT user_id, year.key AS fiscal_year, line->>'id' AS line_id, line->'months' AS months
  FROM stores
  CROSS JOIN LATERAL jsonb_each(budget->'rowsByYear') AS year
  CROSS JOIN LATERAL jsonb_array_elements(year.value) AS line
  WHERE line->>'kind' = 'line'
), cells AS (
  SELECT user_id, fiscal_year, line_id,
         pos - 1 + CASE WHEN jsonb_array_length(months)=11 THEN 1 ELSE 0 END AS month_index,
         value AS actual
  FROM lines CROSS JOIN LATERAL jsonb_array_elements(months) WITH ORDINALITY AS m(value,pos)
  WHERE value <> 'null'::jsonb
), sms AS (
  SELECT user_id, bank, (received_at AT TIME ZONE 'Europe/Moscow')::date AS day,
         count(*) AS events, sum(greatest(kopecks,0)) AS income_kopecks,
         -sum(least(kopecks,0)) AS expense_kopecks
  FROM sms_events GROUP BY 1,2,3
), booked AS (
  SELECT user_id, currency, category, date_trunc('month',occurred_at AT TIME ZONE 'Europe/Moscow')::date AS month,
         count(*) AS operations, sum(greatest(amount,0)) AS income, -sum(least(amount,0)) AS expense
  FROM transactions GROUP BY 1,2,3,4
), statements AS (
  SELECT r.user_id,r.source,r.status,i.item_status,count(*) AS items,
         count(t.id) AS matched_by_external_id
  FROM parsing_requests r JOIN parsing_request_items i ON i.request_id=r.id
  LEFT JOIN transactions t ON t.user_id=r.user_id AND t.external_id=i.external_id
  GROUP BY 1,2,3,4
), candidate_matches AS (
  SELECT s.user_id,s.event_id,count(t.id) AS candidates
  FROM sms_events s JOIN transactions t ON t.user_id=s.user_id AND t.currency='RUB'
   AND t.amount=s.kopecks::numeric/100
   AND (t.occurred_at AT TIME ZONE 'Europe/Moscow')::date=(s.received_at AT TIME ZONE 'Europe/Moscow')::date
  GROUP BY s.user_id,s.event_id
)
SELECT jsonb_build_object(
 'cutover_msk', '2026-11-24T00:00:00+03:00', 'auto_post_enabled', false,
 'users_with_synced_budget', (SELECT count(*) FROM stores WHERE jsonb_typeof(budget->'rowsByYear')='object'),
 'manual_fact_cells', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY user_id,fiscal_year,line_id,month_index) FROM cells c),'[]'),
 'sms_totals',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY user_id,day,bank) FROM sms s),'[]'),
 'booked_totals',COALESCE((SELECT jsonb_agg(to_jsonb(b) ORDER BY user_id,month,currency,category) FROM booked b),'[]'),
 'statement_checks',COALESCE((SELECT jsonb_agg(to_jsonb(st) ORDER BY user_id,source,status,item_status) FROM statements st),'[]'),
 'possible_overlaps',COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY user_id,event_id) FROM candidate_matches o),'[]')
);
