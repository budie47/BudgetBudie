// Starter categories created for a new household. Everything here can be
// renamed, recoloured or archived later in Settings.

// `essential` marks spending that is hard to cut; it sizes the emergency fund.
export const STARTER_EXPENSE_CATEGORIES: { name: string; color: string; essential?: boolean }[] = [
  { name: "Groceries", color: "#2E9E6A", essential: true },
  { name: "Dining out", color: "#D9822B" },
  { name: "Petrol & toll", color: "#3B7DD8", essential: true },
  { name: "Public transport & e-hailing", color: "#5B8DEF", essential: true },
  { name: "Bills & utilities", color: "#7A5AE0", essential: true },
  { name: "Phone & internet", color: "#9B6BD6", essential: true },
  { name: "Home", color: "#B07D4F", essential: true },
  { name: "Shopping", color: "#D6457A" },
  { name: "Health", color: "#D64545", essential: true },
  { name: "Family & kids", color: "#E0A526", essential: true },
  { name: "Education", color: "#2F8F9D", essential: true },
  { name: "Entertainment", color: "#C25FC2" },
  { name: "Travel", color: "#1F9BB8" },
  { name: "Insurance", color: "#5C6F8A", essential: true },
  { name: "Zakat & donations", color: "#3F9E8F" },
  { name: "Personal care", color: "#E06C9F" },
  { name: "Gifts", color: "#E5734A" },
  { name: "Other", color: "#8A9A93" },
];

export const STARTER_INCOME_CATEGORIES: { name: string; color: string }[] = [
  { name: "Salary", color: "#0E7A55" },
  { name: "Bonus", color: "#2E9E6A" },
  { name: "Side income", color: "#3B7DD8" },
  { name: "Dividends & returns", color: "#7A5AE0" },
  { name: "Refunds", color: "#E0A526" },
  { name: "Gifts received", color: "#E5734A" },
  { name: "Other income", color: "#8A9A93" },
];

export type AccountTypeValue = "bank" | "cash" | "ewallet" | "credit_card" | "savings" | "loan" | "asset";

export const ACCOUNT_TYPES: { value: AccountTypeValue; label: string; hint: string }[] = [
  { value: "bank", label: "Bank account", hint: "Current or savings account you spend from" },
  { value: "cash", label: "Cash", hint: "Wallet or purse, including travel cash in another currency" },
  { value: "ewallet", label: "e-Wallet", hint: "Touch 'n Go, GrabPay, Boost, ShopeePay" },
  { value: "credit_card", label: "Credit card", hint: "Spending on it adds to what you owe; paying it off is a transfer" },
  { value: "savings", label: "Savings", hint: "Savings account, fixed deposit, ASB, Tabung Haji" },
  { value: "asset", label: "Other asset", hint: "EPF, investments or anything you update by hand" },
  { value: "loan", label: "Loan", hint: "Car loan, housing loan, PTPTN or personal loan" },
];

/** Accounts whose balance is money owed. */
export function isDebtType(type: string): boolean {
  return type === "loan" || type === "credit_card";
}

/** Accounts that count as saving when money moves into them. */
export function isSavingsType(type: string): boolean {
  return type === "savings" || type === "asset";
}

export function accountTypeLabel(type: string): string {
  return ACCOUNT_TYPES.find((t) => t.value === type)?.label ?? type;
}

export const CATEGORY_COLORS = [
  "#0E7A55",
  "#2E9E6A",
  "#3F9E8F",
  "#2F8F9D",
  "#1F9BB8",
  "#3B7DD8",
  "#5B8DEF",
  "#7A5AE0",
  "#9B6BD6",
  "#C25FC2",
  "#D6457A",
  "#E06C9F",
  "#D64545",
  "#E5734A",
  "#D9822B",
  "#E0A526",
  "#B07D4F",
  "#5C6F8A",
  "#8A9A93",
];

export const TIMEZONES = [
  "Asia/Kuala_Lumpur",
  "Asia/Singapore",
  "Asia/Jakarta",
  "Asia/Bangkok",
  "Asia/Manila",
  "Asia/Brunei",
  "Asia/Hong_Kong",
  "Asia/Tokyo",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
];

// The base currency choices, and every currency Bank Negara Malaysia publishes a daily rate for.
export const CURRENCIES = [
  "MYR", "SGD", "THB", "IDR", "PHP", "BND", "VND", "KHR", "MMK",
  "USD", "EUR", "GBP", "AUD", "NZD", "JPY", "KRW", "CNY", "HKD", "TWD",
  "INR", "PKR", "NPR", "SAR", "AED", "EGP", "CAD", "CHF",
];

export const CURRENCY_NAMES: Record<string, string> = {
  MYR: "Malaysian ringgit", SGD: "Singapore dollar", THB: "Thai baht", IDR: "Indonesian rupiah",
  PHP: "Philippine peso", BND: "Brunei dollar", VND: "Vietnamese dong", KHR: "Cambodian riel",
  MMK: "Myanmar kyat", USD: "US dollar", EUR: "Euro", GBP: "British pound", AUD: "Australian dollar",
  NZD: "New Zealand dollar", JPY: "Japanese yen", KRW: "Korean won", CNY: "Chinese yuan",
  HKD: "Hong Kong dollar", TWD: "Taiwan dollar", INR: "Indian rupee", PKR: "Pakistani rupee",
  NPR: "Nepalese rupee", SAR: "Saudi riyal", AED: "UAE dirham", EGP: "Egyptian pound",
  CAD: "Canadian dollar", CHF: "Swiss franc",
};

export const DEBT_KINDS: { value: "hire_purchase" | "housing" | "ptptn" | "personal" | "other"; label: string }[] = [
  { value: "hire_purchase", label: "Car loan (hire purchase)" },
  { value: "housing", label: "Housing loan" },
  { value: "ptptn", label: "PTPTN" },
  { value: "personal", label: "Personal loan" },
  { value: "other", label: "Other debt" },
];

export function debtKindLabel(kind: string | null): string {
  return DEBT_KINDS.find((k) => k.value === kind)?.label ?? "Loan";
}
