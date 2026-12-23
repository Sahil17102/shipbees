-- Must return zero rows before the production migration is approved.
WITH awbs AS (
  SELECT 'b2c' source, id, awb_number,
    upper(regexp_replace(trim(awb_number), '[^A-Za-z0-9]', '', 'g')) normalized_awb
  FROM b2c_orders WHERE nullif(trim(awb_number), '') IS NOT NULL
  UNION ALL
  SELECT 'b2b', id, awb_number,
    upper(regexp_replace(trim(awb_number), '[^A-Za-z0-9]', '', 'g'))
  FROM b2b_orders WHERE nullif(trim(awb_number), '') IS NOT NULL
)
SELECT normalized_awb, count(*) occurrence_count,
  json_agg(json_build_object('source', source, 'id', id, 'masked_awb', left(awb_number, 3) || '***' || right(awb_number, 3))) records
FROM awbs GROUP BY normalized_awb HAVING count(*) > 1 ORDER BY occurrence_count DESC;
