ALTER TABLE "bd_cases" ADD COLUMN "criteria" jsonb;--> statement-breakpoint
-- Existing cases keep the criteria in force today (so nothing they show changes).
UPDATE "bd_cases" SET "criteria" = COALESCE(
  (SELECT jsonb_build_object(
     'paybackNormalMaxMonths', s."payback_normal_max_months",
     'paybackPessimisticMaxMonths', s."payback_pessimistic_max_months",
     'maxCapital', s."max_capital",
     'targetMonthlyProfit', s."target_monthly_profit")
   FROM "bd_settings" s WHERE s."id" = 1),
  '{"paybackNormalMaxMonths":12,"paybackPessimisticMaxMonths":24,"maxCapital":null,"targetMonthlyProfit":null}'::jsonb
) WHERE "criteria" IS NULL;
