UPDATE "Setting"
SET "value" = jsonb_build_object(
  'tens', 10,
  'hundreds', 100,
  'milhar', 1000,
  'quina', 10000,
  'sena', 100000
)::text
WHERE "key" = 'numeric_prize_multipliers';
