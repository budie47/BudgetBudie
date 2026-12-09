ALTER TABLE "categories" ADD COLUMN "essential" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "is_emergency_fund" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "households" ADD COLUMN "payday" smallint;--> statement-breakpoint
ALTER TABLE "households" ADD COLUMN "emergency_months" smallint DEFAULT 3 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "goals_one_emergency_fund_idx" ON "goals" USING btree ("owner_id") WHERE "goals"."is_emergency_fund";--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_payday_range" CHECK ("households"."payday" between 1 and 31);--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_emergency_months_range" CHECK ("households"."emergency_months" between 1 and 12);--> statement-breakpoint
-- Starter categories that are usually essential. Everyone can change these in Settings.
UPDATE "categories" SET "essential" = true WHERE "kind" = 'expense' AND "name" IN ('Groceries', 'Petrol & toll', 'Public transport & e-hailing', 'Bills & utilities', 'Phone & internet', 'Home', 'Health', 'Family & kids', 'Education', 'Insurance');
