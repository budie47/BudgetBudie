import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// Money columns use NUMERIC so amounts are stored exactly as entered (83.85),
// never as floating-point numbers.
const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

export const userRole = pgEnum("user_role", ["owner", "member", "viewer"]);
export const accountType = pgEnum("account_type", ["bank", "cash", "ewallet", "credit_card", "savings"]);
export const categoryKind = pgEnum("category_kind", ["expense", "income"]);
export const transactionType = pgEnum("transaction_type", ["expense", "income"]);
// "private" means only the owner sees it; "household" means every member does.
export const visibility = pgEnum("visibility", ["private", "household"]);

export const households = pgTable("households", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  baseCurrency: varchar("base_currency", { length: 3 }).notNull().default("MYR"),
  timezone: text("timezone").notNull().default("Asia/Kuala_Lumpur"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("accounts_household_idx").on(t.householdId)],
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
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("categories_household_idx").on(t.householdId)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    type: transactionType("type").notNull(),
    // Always positive; the type says which way the money moved.
    amount: money("amount").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("MYR"),
    occurredOn: date("occurred_on", { mode: "string" }).notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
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
    index("transactions_household_date_idx").on(t.householdId, t.occurredOn),
    index("transactions_account_idx").on(t.accountId),
    index("transactions_category_idx").on(t.categoryId),
    index("transactions_receipt_idx").on(t.receiptId),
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
export type Visibility = (typeof visibility.enumValues)[number];
export type UserRole = (typeof userRole.enumValues)[number];
export type AccountType = (typeof accountType.enumValues)[number];
export type TransactionType = (typeof transactionType.enumValues)[number];
