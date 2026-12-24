# Changelog

## Unreleased

- **New Home page.** What's left to spend always comes first, with a chart of the month so far against your budget. From the 7th, it also estimates where you'll finish at the current rate.
- **To do** gathers cards and debts to pay, bills due, receipts to review and expenses without a category in one list. To skip a bill, open Plan → Bills.
- Budgets on Home show the ones that need attention first, each with a mark for where even spending would be today.
- On wide screens, Home uses two columns.
- Categories with familiar names (in English or Malay) get an icon in budgets on Home and in lists of entries.
- New fonts (Lexend and Source Sans 3), and amber and pale green shades that are easier to read in light mode.

## 1.7.0 (19 December 2026)

- **Pots (tabung)** replace savings goals. Your goals carry over with their amounts and history. A target is now optional, so a pot can simply hold money set aside.
- **Move money between pots** in the same account, with undo. Each account shows how much isn't in any pot.
- **Card payment pots**: link a pot to a credit card. When you spend on the card, choose the pot or account the money comes from, and the same amount moves into the card's pot. It's preselected from what you used last time for that category, works for scanned receipts too, and follows the entry if you change or delete it.
- The card's pot shows what's owed, put aside and not covered, and lists card spending with nothing set aside. On the day you choose (the 1st by default), Home reminds you to pay it with the amount filled in.
- **Repeating transfers can go into a pot.** Before, they reached the account but weren't counted in any goal. Open each one under Plan → Bills to choose its pot.
- Money in a card payment pot isn't counted as saved, and Can I afford it? doesn't treat it as spare.

## 1.6.1 (9 December 2026)

- With `ASK_AI_REWORD=on`, Gemini now writes a real reply instead of repeating the answer: the direct answer first, then what matters most (the goal furthest behind, the bill due first), in natural English or Malay. Answers that are only a list, like goals and debts, get a reply too.
- The number check is unchanged: a reply with any number that isn't in the answer is thrown away. When that happens, the server log says why.

## 1.6.0 (9 December 2026)

- **Ask with Google Gemini** (optional, off by default): set `ASK_AI=gemini` and a paid `GEMINI_API_KEY` and Ask uses Gemini for questions its own rules can't read. With `ASK_AI_REWORD=on`, Gemini also words the answers in English or Malay.
- Every number still comes from BudgetBudie. A price Gemini reads is only kept if it's in the question, and a worded answer with any number that isn't in the plain answer is thrown away.
- Each answer says when Gemini was used, and worded answers have **Show the plain answer**.
- Only the question (and, when rewording, the answer's text) is sent; never your entries or accounts. If Gemini is off, slow, failing or over the monthly limit (`ASK_AI_MONTHLY_LIMIT`, default 1,000 calls), Ask answers with its rules as before.
- **Settings → Ask** shows whether Gemini is on and how many calls were made this month.

## 1.5.0 (9 December 2026)

- **Ask**: type questions about your money in English, Malay or a mix ("boleh ke aku beli PS5 RM2.4k hujung tahun?"). It answers whether you can afford something and by when, how much is free to spend until payday, what to pay or save first, where the money went, and how goals and debts are doing.
- Reads amounts ("RM3.5k", "2 ribu", "seribu lima ratus"), dates ("bulan depan", "hujung tahun", "in 6 months", "by Raya", "CNY") and follow-ups ("what about by June?", "kalau RM 2,000?"). Each answer shows how the question was read.
- Answers in English or Malay, or **Auto** to match the question. Tap a suggestion to ask the next question.
- No AI, and nothing is saved: the conversation lives only in the browser tab. Investment questions are politely declined.
- Ask is in the menu, at the top on phones, and on the Priorities card on Home.
- Local AI test results for small models on a home server are in `bench/llm/RESULTS.md`.

## 1.4.0 (9 December 2026)

- **Can I afford it?** Type a price and an optional date. BudgetBudie says whether you can buy it now, whether savings can cover it and still leave your emergency fund intact, or how much to save from each salary and the month you'll have it. It suggests cuts from optional categories when it doesn't fit, and **Make this a savings goal** fills in a new goal. The figures behind every answer are shown.
- **Your priorities** on Home: overdue payments, a starter emergency fund, credit card balances (highest interest first), the full emergency fund, goals behind schedule, then everything else.
- Works from the start: with under 3 full months of entries, it uses your repeating bills plus your day-to-day spending so far.
- Categories can be marked **Essential**. Starter categories like groceries, utilities and insurance are ticked for you.
- **Settings → Household** has a payday and an emergency fund size (3 to 12 months of essentials).
- A savings goal can be marked as your **emergency fund**.
- Home shows how many recent expenses need a category, and Activity can filter to **No category**.
- Debts without an interest rate get a reminder, and Bills suggests adding yearly costs.
- Two new MCP tools, `check_affordability` and `get_priorities`, give Claude the same exact numbers as the app.

## 1.3.0 (4 December 2026)

- Ask Claude about your budget: a built-in, read-only MCP server at `/api/mcp`. Create a personal access token under **Settings → Claude access** and connect Claude Code with one command.
- Tools: overview, accounts, categories, transaction search with totals, month summary with budgets, debts with monthly status, goals, bills, trips, trends and top shops and items.
- Tokens see only what their owner sees in the app, respect hidden savings, are stored as hashes, and are revoked when the password is changed or reset, or the member is removed.

## 1.2.0 (1 December 2026)

- Debts show what's outstanding and how many payments are left.
- Each debt has a monthly status: a month is **Paid** once the payments in it reach the monthly instalment (or a credit card's minimum payment), and **Unpaid** if they fall short. The Debts page shows this month plus the last six, and each debt's page lists the last 12 months with what was paid and what was owed after.
- A due-date reminder now stays on Home until the full instalment is paid, not just any part of it.

## 1.1.0 (27 November 2026)

- Hide savings: an eye button on Accounts and Home hides savings and asset balances and leaves them out of the totals and Reports' net worth. It's a setting per person and follows you across devices.

## 1.0.0 (27 November 2026)

The first release. BudgetBudie is a self-hosted family budgeting app that runs in Docker on your own server.

**Everyday money**
- Accounts: bank, cash, e-wallet, credit card, savings, loans and other assets, each in its own currency
- Expenses, income and transfers, with categories, shop names, notes and who paid
- Activity with month view, search and filters by type, account, category, person and trip
- Amounts stored as exact decimals (RM 83.85 is 83.85)

**Family**
- Invite members with a one-time link; owner, adult member and viewer roles
- Everything private by default; share accounts, budgets, goals, trips, bills or single entries with the household

**Planning**
- Monthly budgets per category from the 1st, with roll-over and alerts at 80% and 100%
- Savings goals with progress and the monthly amount needed
- Loans and credit cards with due-date reminders and estimated payoff dates
- Bills and repeats, added automatically or marked paid from Home
- Trips that group travel spending in the local currency

**Receipts**
- Photo and PDF receipts read on your own server (RapidOCR), in English and Bahasa Melayu
- Review screen with a totals check for SST, service charge, discounts and 5-sen rounding
- Category suggestions that learn from your choices; one receipt can split by category

**Currencies**
- 27 currencies with Bank Negara Malaysia's daily rate, or the amount from your card statement
- Budgets, totals and net worth in your base currency

**Reports and data**
- Month by month income and spending, categories against last month, net worth over time, most-bought items, top shops
- CSV export, and CSV import of bank statements with preview, duplicate check and category suggestions
- Nightly backups with a restore command

**Self-hosting**
- Docker Compose with images for amd64 and arm64
- Remote access over Tailscale with HTTPS, and install to your phone's home screen
- No telemetry; the only outside request is for exchange rates, which can be turned off
