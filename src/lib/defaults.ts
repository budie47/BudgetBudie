// Starter categories created for a new household. Everything here can be
// renamed, recoloured or archived later in Settings.

export const STARTER_EXPENSE_CATEGORIES: { name: string; color: string }[] = [
  { name: "Groceries", color: "#2E9E6A" },
  { name: "Dining out", color: "#D9822B" },
  { name: "Petrol & toll", color: "#3B7DD8" },
  { name: "Public transport & e-hailing", color: "#5B8DEF" },
  { name: "Bills & utilities", color: "#7A5AE0" },
  { name: "Phone & internet", color: "#9B6BD6" },
  { name: "Home", color: "#B07D4F" },
  { name: "Shopping", color: "#D6457A" },
  { name: "Health", color: "#D64545" },
  { name: "Family & kids", color: "#E0A526" },
  { name: "Education", color: "#2F8F9D" },
  { name: "Entertainment", color: "#C25FC2" },
  { name: "Travel", color: "#1F9BB8" },
  { name: "Insurance", color: "#5C6F8A" },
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

export const ACCOUNT_TYPES: { value: "bank" | "cash" | "ewallet" | "credit_card" | "savings"; label: string; hint: string }[] =
  [
    { value: "bank", label: "Bank account", hint: "Current or savings account you spend from" },
    { value: "cash", label: "Cash", hint: "Wallet or purse" },
    { value: "ewallet", label: "e-Wallet", hint: "Touch 'n Go, GrabPay, Boost, ShopeePay" },
    { value: "credit_card", label: "Credit card", hint: "Enter what you owe as a negative opening balance" },
    { value: "savings", label: "Savings", hint: "Fixed deposit, ASB, Tabung Haji, other savings" },
  ];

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

export const CURRENCIES = ["MYR", "SGD", "IDR", "THB", "PHP", "BND", "USD", "EUR", "GBP", "AUD", "JPY"];
