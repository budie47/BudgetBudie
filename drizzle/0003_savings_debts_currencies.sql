CREATE TYPE "public"."debt_kind" AS ENUM('hire_purchase', 'housing', 'ptptn', 'personal', 'other');--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'loan';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'asset';--> statement-breakpoint
ALTER TYPE "public"."transaction_type" ADD VALUE 'transfer';--> statement-breakpoint
CREATE TABLE "exchange_rates" (
	"currency" varchar(3) NOT NULL,
	"date" date NOT NULL,
	"myr_per_unit" numeric(20, 10) NOT NULL,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exchange_rates_currency_date_pk" PRIMARY KEY("currency","date")
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"target_amount" numeric(14, 2) NOT NULL,
	"starting_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"target_date" date,
	"account_id" uuid NOT NULL,
	"color" varchar(7) NOT NULL,
	"visibility" "visibility" DEFAULT 'private' NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_target_positive" CHECK ("goals"."target_amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"currency" varchar(3) NOT NULL,
	"budget" numeric(14, 2),
	"visibility" "visibility" DEFAULT 'private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trips_dates_order" CHECK ("trips"."end_date" >= "trips"."start_date")
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "debt_kind" "debt_kind";--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "original_amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "interest_rate" numeric(6, 3);--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "monthly_payment" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "due_day" smallint;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "base_amount" numeric(14, 2);--> statement-breakpoint
-- Entries before this version were all in their account's currency, which was always the base currency.
UPDATE "transactions" SET "base_amount" = "amount";--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "base_amount" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "fx_rate" numeric(20, 10);--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "to_account_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "to_amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "goal_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "trip_id" uuid;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goals_household_idx" ON "goals" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "trips_household_idx" ON "trips" USING btree ("household_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_to_account_id_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_to_account_idx" ON "transactions" USING btree ("to_account_id");--> statement-breakpoint
CREATE INDEX "transactions_goal_idx" ON "transactions" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "transactions_trip_idx" ON "transactions" USING btree ("trip_id");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_due_day_range" CHECK ("accounts"."due_day" between 1 and 31);--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_to_amount_positive" CHECK ("transactions"."to_amount" > 0);