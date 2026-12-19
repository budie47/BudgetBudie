CREATE TABLE "pot_moves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"from_goal_id" uuid,
	"to_goal_id" uuid,
	"amount" numeric(14, 2) NOT NULL,
	"occurred_on" date NOT NULL,
	"transaction_id" uuid,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pot_moves_amount_positive" CHECK ("pot_moves"."amount" > 0),
	CONSTRAINT "pot_moves_sides" CHECK ("pot_moves"."from_goal_id" is distinct from "pot_moves"."to_goal_id")
);
--> statement-breakpoint
ALTER TABLE "goals" ALTER COLUMN "target_amount" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "card_account_id" uuid;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "card_linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "card_pay_day" smallint;--> statement-breakpoint
ALTER TABLE "recurring" ADD COLUMN "goal_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "covers_id" uuid;--> statement-breakpoint
ALTER TABLE "pot_moves" ADD CONSTRAINT "pot_moves_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pot_moves" ADD CONSTRAINT "pot_moves_from_goal_id_goals_id_fk" FOREIGN KEY ("from_goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pot_moves" ADD CONSTRAINT "pot_moves_to_goal_id_goals_id_fk" FOREIGN KEY ("to_goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pot_moves" ADD CONSTRAINT "pot_moves_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pot_moves" ADD CONSTRAINT "pot_moves_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pot_moves_from_idx" ON "pot_moves" USING btree ("from_goal_id");--> statement-breakpoint
CREATE INDEX "pot_moves_to_idx" ON "pot_moves" USING btree ("to_goal_id");--> statement-breakpoint
CREATE INDEX "pot_moves_transaction_idx" ON "pot_moves" USING btree ("transaction_id");--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_card_account_id_accounts_id_fk" FOREIGN KEY ("card_account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring" ADD CONSTRAINT "recurring_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_covers_id_transactions_id_fk" FOREIGN KEY ("covers_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "goals_one_pot_per_card_idx" ON "goals" USING btree ("owner_id","card_account_id") WHERE not "goals"."archived";--> statement-breakpoint
CREATE INDEX "transactions_covers_idx" ON "transactions" USING btree ("covers_id");--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_card_pay_day_range" CHECK ("goals"."card_pay_day" between 1 and 31);