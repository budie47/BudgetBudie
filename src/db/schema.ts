import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  primaryKey,
  smallint,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// Money columns use NUMERIC so amounts are stored exactly as entered (83.85),
// never as floating-point numbers.
const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

export const userRole = pgEnum("user_role", ["owner", "member", "viewer"]);
// "loan" and "credit_card" accounts are debts: their balance is negative while money is owed.
// "asset" is for balances you update by hand, such as EPF or ASB.
export const accountType = pgEnum("account_type", ["bank", "cash", "ewallet", "credit_card", "savings", "loan", "asset"]);
export const debtKind = pgEnum("debt_kind", ["hire_purchase", "housing", "ptptn", "personal", "other"]);
export const categoryKind = pgEnum("category_kind", ["expense", "income"]);
// A transfer moves money from one account to another, including paying a debt
// or saving towards a goal. It is never counted as spending or income.
export const transactionType = pgEnum("transaction_type", ["expense", "income", "transfer"]);
// "private" means only the owner sees it; "household" means every member does.
export const visibility = pgEnum("visibility", ["private", "household"]);

export const households = pgTable("households", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  baseCurrency: varchar("base_currency", { length: 3 }).notNull().default("MYR"),
  timezone: text("timezone").notNull().default("Asia/Kuala_Lumpur"),
  // Day of the month the main salary arrives, 1 to 31 (31 means the last
  // day). When empty, the advice uses the day of the biggest repeating income.
  payday: smallint("payday"),
  // How many months of essential costs the emergency fund should cover.
  emergencyMonths: smallint("emergency_months").notNull().default(3),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("households_payday_range", sql`${t.payday} between 1 and 31`),
  check("households_emergency_months_range", sql`${t.emergencyMonths} between 1 and 12`),
]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  householdId: uuid("household_id")
    .notNull()
    .references(() => households.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  // Always stored lowercased.
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("member"),
  // Removed members keep their history but can no longer sign in.
  disabled: boolean("disabled").notNull().default(false),
  // Hides savings and asset balances and totals, so a big number doesn't
  // make spending feel easier. Each person chooses for themselves.
  hideSavings: boolean("hide_savings").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
});

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    // SHA-256 of the invite token; the link itself is shown once and never stored.
    tokenHash: text("token_hash").notNull().unique(),
    role: userRole("role").notNull(),
    name: text("name"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    usedBy: uuid("used_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("invites_household_idx").on(t.householdId)],
);

export const sessions = pgTable(
  "sessions",
  {
    // SHA-256 of the cookie token; the raw token is never stored.
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    userAgent: text("user_agent"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// Personal access tokens for the MCP endpoint, so an AI assistant can read
// what this person can see. Read-only; revoked by deleting the row.
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // SHA-256 of the token; the raw token is shown once and never stored.
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [index("api_tokens_user_idx").on(t.userId)],
);

// Calls Ask made to an outside AI model, per month, so a monthly limit can be
// kept and the cost shown. Only counts; no questions or answers are stored.
export const aiUsage = pgTable("ai_usage", {
  // "YYYY-MM"
  month: text("month").primaryKey(),
  requests: integer("requests").notNull().default(0),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    type: accountType("type").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("MYR"),
    // Negative for money owed, e.g. a credit card balance.
    openingBalance: money("opening_balance").notNull().default("0"),
    visibility: visibility("visibility").notNull().default("private"),
    archived: boolean("archived").notNull().default(false),
    // Debt details, for loans and credit cards.
    debtKind: debtKind("debt_kind"),
    // The amount first borrowed, to show how much has been paid off.
    originalAmount: money("original_amount"),
    // Yearly interest rate in percent, e.g. 3.25. Zero when the balance
    // already includes the interest, as with most hire purchase loans.
    interestRate: numeric("interest_rate", { precision: 6, scale: 3 }),
    monthlyPayment: money("monthly_payment"),
    // Day of the month a payment is due, 1 to 31 (31 means the last day).
    dueDay: smallint("due_day"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("accounts_household_idx").on(t.householdId),
    check("accounts_due_day_range", sql`${t.dueDay} between 1 and 31`),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: categoryKind("kind").notNull(),
    color: varchar("color", { length: 7 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    // Spending you can't easily cut, such as groceries, utilities and school
    // fees. Sizes the emergency fund; only other categories are suggested as cuts.
    essential: boolean("essential").notNull().default(false),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("categories_household_idx").on(t.householdId)],
);

// Pots (tabung): money set aside inside an account for something, such as a
// trip, a car fund or a credit card bill. Called goals in the code and the
// addresses because they began as savings goals.
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    // In the currency of the pot's account. Empty when there's no target.
    targetAmount: money("target_amount"),
    // Money already put aside before the pot was created.
    startingAmount: money("starting_amount").notNull().default("0"),
    targetDate: date("target_date", { mode: "string" }),
    // Where the money is kept. Transfers into this account tagged with the
    // goal add to it; transfers out of it tagged with the goal take from it.
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    color: varchar("color", { length: 7 }).notNull(),
    visibility: visibility("visibility").notNull().default("private"),
    // The safety net the advice checks first. Each person can mark one goal.
    isEmergencyFund: boolean("is_emergency_fund").notNull().default(false),
    // A card payment pot: holds the money for what was already spent on this
    // credit card until the card is paid.
    cardAccountId: uuid("card_account_id").references(() => accounts.id),
    // When the card was chosen; older card entries aren't listed as "not set aside".
    cardLinkedAt: timestamp("card_linked_at", { withTimezone: true }),
    // Day of the month you pay the card from the pot, 1 to 31 (31 means the last day).
    cardPayDay: smallint("card_pay_day"),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("goals_target_positive", sql`${t.targetAmount} > 0`),
    index("goals_household_idx").on(t.householdId),
    uniqueIndex("goals_one_emergency_fund_idx").on(t.ownerId).where(sql`${t.isEmergencyFund}`),
    // Each person has at most one active pot per card.
    uniqueIndex("goals_one_pot_per_card_idx").on(t.ownerId, t.cardAccountId).where(sql`not ${t.archived}`),
    check("goals_card_pay_day_range", sql`${t.cardPayDay} between 1 and 31`),
  ],
);

export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    // Filled in for new entries while the trip is on.
    currency: varchar("currency", { length: 3 }).notNull(),
    // Optional spending limit for the whole trip, in the base currency.
    budget: money("budget"),
    visibility: visibility("visibility").notNull().default("private"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("trips_dates_order", sql`${t.endDate} >= ${t.startDate}`), index("trips_household_idx").on(t.householdId)],
);

// Daily rates fetched from Bank Negara Malaysia, cached so each is only
// fetched once. Stored as ringgit per 1 unit of the currency.
export const exchangeRates = pgTable(
  "exchange_rates",
  {
    currency: varchar("currency", { length: 3 }).notNull(),
    date: date("date", { mode: "string" }).notNull(),
    myrPerUnit: numeric("myr_per_unit", { precision: 20, scale: 10 }).notNull(),
    source: text("source").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.currency, t.date] })],
);

export const recurringFrequency = pgEnum("recurring_frequency", ["weekly", "monthly", "yearly"]);

// A bill, subscription, salary or regular transfer that repeats. When
// `autoAdd` is on, the entry is added by itself on the due day; otherwise Home
// shows it as due and you mark it paid.
export const recurring = pgTable(
  "recurring",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    type: transactionType("type").notNull(),
    amount: money("amount").notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    toAccountId: uuid("to_account_id").references(() => accounts.id),
    // Transfers only: the pot the money goes into (or comes out of).
    goalId: uuid("goal_id").references(() => goals.id, { onDelete: "set null" }),
    categoryId: uuid("category_id").references(() => categories.id),
    merchant: text("merchant"),
    frequency: recurringFrequency("frequency").notNull().default("monthly"),
    // Repeats every N weeks, months or years.
    every: smallint("every").notNull().default(1),
    // Monthly and yearly bills keep this day of the month, moved back in short months.
    anchorDay: smallint("anchor_day").notNull(),
    nextDate: date("next_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    autoAdd: boolean("auto_add").notNull().default(false),
    visibility: visibility("visibility").notNull().default("private"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("recurring_amount_positive", sql`${t.amount} > 0`),
    check("recurring_every_range", sql`${t.every} between 1 and 52`),
    index("recurring_household_idx").on(t.householdId),
    index("recurring_due_idx").on(t.active, t.nextDate),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    type: transactionType("type").notNull(),
    // Always positive; the type says which way the money moved. The amount is
    // in `currency`, which is the account's currency or, for spending abroad
    // from a base-currency account, the foreign currency.
    amount: money("amount").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("MYR"),
    // The amount in the household's base currency (RM), used for budgets and
    // totals. Equal to `amount` unless the entry is in a foreign currency.
    baseAmount: money("base_amount").notNull(),
    // Base currency per 1 unit of `currency`, as used for `baseAmount`.
    fxRate: numeric("fx_rate", { precision: 20, scale: 10 }),
    occurredOn: date("occurred_on", { mode: "string" }).notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    // Transfers only: where the money went, and how much arrived there in that
    // account's currency.
    toAccountId: uuid("to_account_id").references(() => accounts.id),
    toAmount: money("to_amount"),
    // A transfer into (or out of) a savings goal's account.
    goalId: uuid("goal_id").references(() => goals.id, { onDelete: "set null" }),
    tripId: uuid("trip_id").references(() => trips.id, { onDelete: "set null" }),
    // A transfer that sets money aside for a credit card entry. It follows
    // that entry: changed with it, and deleted with it.
    coversId: uuid("covers_id").references((): AnyPgColumn => transactions.id, { onDelete: "cascade" }),
    // Set when the entry was added from a recurring bill.
    recurringId: uuid("recurring_id").references(() => recurring.id, { onDelete: "set null" }),
    categoryId: uuid("category_id").references(() => categories.id),
    merchant: text("merchant"),
    note: text("note"),
    // Entries in a shared account are always visible to the household; this
    // shares a single entry from a private account.
    visibility: visibility("visibility").notNull().default("private"),
    // Set when the entry came from a scanned receipt; one receipt can become
    // several entries when its items are in different categories.
    receiptId: uuid("receipt_id"),
    paidBy: uuid("paid_by")
      .notNull()
      .references(() => users.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("transactions_amount_positive", sql`${t.amount} > 0`),
    check("transactions_to_amount_positive", sql`${t.toAmount} > 0`),
    index("transactions_household_date_idx").on(t.householdId, t.occurredOn),
    index("transactions_account_idx").on(t.accountId),
    index("transactions_to_account_idx").on(t.toAccountId),
    index("transactions_goal_idx").on(t.goalId),
    index("transactions_trip_idx").on(t.tripId),
    index("transactions_category_idx").on(t.categoryId),
    index("transactions_receipt_idx").on(t.receiptId),
    index("transactions_covers_idx").on(t.coversId),
  ],
);

// Money moved between two pots kept in the same account. The account's balance
// doesn't change, so this isn't an entry. An empty side means money in the
// account that isn't in any pot.
export const potMoves = pgTable(
  "pot_moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    fromGoalId: uuid("from_goal_id").references(() => goals.id, { onDelete: "cascade" }),
    toGoalId: uuid("to_goal_id").references(() => goals.id, { onDelete: "cascade" }),
    // Always positive, in the currency of the pots' account.
    amount: money("amount").notNull(),
    occurredOn: date("occurred_on", { mode: "string" }).notNull(),
    // The credit card entry this money was set aside for. Changed and deleted with it.
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "cascade" }),
    note: text("note"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("pot_moves_amount_positive", sql`${t.amount} > 0`),
    check("pot_moves_sides", sql`${t.fromGoalId} is distinct from ${t.toGoalId}`),
    index("pot_moves_from_idx").on(t.fromGoalId),
    index("pot_moves_to_idx").on(t.toGoalId),
    index("pot_moves_transaction_idx").on(t.transactionId),
  ],
);

export const receiptStatus = pgEnum("receipt_status", ["queued", "reading", "ready", "failed", "saved"]);

export const receipts = pgTable(
  "receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    // Relative to the receipts folder, e.g. "<household>/2026/11/<id>.jpg".
    filePath: text("file_path").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    status: receiptStatus("status").notNull().default("queued"),
    error: text("error"),
    // OCR lines and the parsed draft, kept so a bad read can be checked or re-run.
    ocr: jsonb("ocr"),
    draft: jsonb("draft"),
    readMs: integer("read_ms"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("receipts_household_status_idx").on(t.householdId, t.status)],
);

export const lineItems = pgTable(
  "line_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // The line exactly as read from the receipt.
    rawText: text("raw_text"),
    quantity: numeric("quantity", { precision: 10, scale: 3 }),
    amount: money("amount").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("line_items_transaction_idx").on(t.transactionId)],
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    // Monthly limit. Budget months always run from the 1st to the last day.
    amount: money("amount").notNull(),
    visibility: visibility("visibility").notNull().default("private"),
    // Carry what's left (or overspent) into the next month.
    rollover: boolean("rollover").notNull().default(false),
    // First month the budget applies to, as "YYYY-MM-01".
    startMonth: date("start_month", { mode: "string" }).notNull(),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("budgets_amount_positive", sql`${t.amount} > 0`), index("budgets_household_idx").on(t.householdId)],
);

export type Household = typeof households.$inferSelect;
export type User = typeof users.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type Receipt = typeof receipts.$inferSelect;
export type LineItem = typeof lineItems.$inferSelect;
export type Invite = typeof invites.$inferSelect;
export type PotMove = typeof potMoves.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type Trip = typeof trips.$inferSelect;
export type Recurring = typeof recurring.$inferSelect;
export type ApiToken = typeof apiTokens.$inferSelect;
export type DebtKind = (typeof debtKind.enumValues)[number];
export type Visibility = (typeof visibility.enumValues)[number];
export type UserRole = (typeof userRole.enumValues)[number];
export type AccountType = (typeof accountType.enumValues)[number];
export type TransactionType = (typeof transactionType.enumValues)[number];
