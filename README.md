# BudgetBudie

A self-hosted family budgeting app. Track spending and income from any device. It runs in Docker on your own server, so your financial data stays at home.

> **Status:** 1.0. See the [changelog](CHANGELOG.md).

## Features

- Setup wizard that creates your household and owner account
- Accounts: bank, cash, e-wallet, credit card, savings, loans and other assets, each in its own currency, with net worth
- Expenses and income with categories, notes and shop names
- Activity list with month view, search and filters
- Home dashboard: this month's spending, income and where it went
- Editable starter categories, tuned for Malaysia
- Amounts stored as exact decimals: RM 83.85 is saved as 83.85, never as a floating-point number
- Family members: invite with a one-time link, roles (owner, adult member, viewer), remove access, reset passwords
- Private by default: accounts, budgets and entries are "Only me" until you share them with the household
- Monthly budgets per category that reset on the 1st, with optional roll-over
- Home shows what's left to spend, a safe daily amount, and alerts at 80% and 100% of a budget
- Receipt scanning on your own server: snap a photo or upload a PDF, it's read in the background, and you review the items before saving. English and Bahasa Melayu, SST, service charge, discounts and 5-sen rounding. One receipt can split into entries by category
- Transfers between accounts, which never count as spending
- Pots (tabung) for money you set aside inside an account, with an optional target and date, and moves between pots
- Card payment pots: each time you spend on a credit card, the money to pay it moves into the card's pot, so it's ready on pay day
- Debts: car loan, housing loan, PTPTN, personal loans and credit cards, with due-date reminders, monthly paid/unpaid status and an estimated payoff date
- Spending abroad: enter the amount in THB, SGD or any of 27 currencies and see it in RM, using Bank Negara Malaysia's daily rate or the amount on your card statement
- Trips that group travel spending, with a trip budget, and fill in the local currency while you're away
- Bills and repeats: subscriptions, salary and instalments added automatically, and reminders on Home for bills that change, like electricity
- Reports: month by month income and spending, where the money went compared with last month, net worth over time, most-bought items and top shops
- CSV export of everything you can see, and CSV import of bank statements with a preview, duplicate check and category suggestions
- Installs to your phone's home screen and opens like an app, over Tailscale's HTTPS address
- "Can I afford it?": type a price and an optional date to see if you can buy it now, when, and how much to save each month, worked out exactly from your own income, spending, bills, debts and goals
- Ask: type questions in English, Malay or a mix ("boleh ke aku beli PS5 RM2.4k hujung tahun?") and get answers from the same figures, with nothing saved. Optionally uses Google Gemini for questions the rules can't read
- Priorities on Home: what to do with spare money, in order (overdue payments, emergency fund, credit cards, goals)
- Ask Claude about your budget: a read-only MCP server built in, with personal access tokens that see only what you can see
- Nightly database backups to any folder or network share, with a restore command
- Works on phones, tablets and desktops, in light and dark mode


## Quick start

You need a Linux machine with Docker and Docker Compose.

```bash
mkdir budgetbudie && cd budgetbudie
curl -fsSLO https://raw.githubusercontent.com/budie47/BudgetBudie/main/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/budie47/BudgetBudie/main/.env.example
```

Edit `.env` and set at least `POSTGRES_PASSWORD` (for example the output of `openssl rand -base64 24`). Then:

```bash
docker compose up -d
```

Open `http://<server-ip>:3000` and complete the setup wizard. Do this straight away: until setup is done, anyone on your network who opens the page could create the owner account.

Running on Proxmox? See [docs/proxmox.md](docs/proxmox.md) for the LXC container, backups to a network share, and Proxmox's own backups.

### Build from source instead

```bash
git clone https://github.com/budie47/BudgetBudie.git && cd BudgetBudie
cp .env.example .env   # then edit it
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

## Settings

All settings live in `.env` next to `docker-compose.yml`.

| Setting | Default | What it does |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | (required) | Password for the built-in database |
| `TZ` | `Asia/Kuala_Lumpur` | Time zone for "today", months and the backup time |
| `APP_PORT` | `3000` | Port the app listens on |
| `APP_URL` | (empty) | Fixed address for invite links. Leave empty to use the address you're browsing on |
| `DATA_PATH` | `./data` | Database and receipt files |
| `BACKUP_PATH` | `./backups` | Where backups are written. Use a different disk or a network share |
| `BACKUP_TIME` | `03:00` | Daily backup time, 24-hour clock |
| `BACKUP_KEEP_DAYS` | `14` | Backups older than this are deleted |
| `FX_SOURCE` | `bnm` | `bnm` fetches daily exchange rates from Bank Negara Malaysia; `off` never fetches |
| `ASK_AI` | `off` | `gemini` lets Ask use Google Gemini; see [Ask with Gemini](#ask-with-gemini-optional) |
| `GEMINI_API_KEY` | (empty) | Paid Gemini API key, needed when `ASK_AI=gemini` |
| `ASK_AI_MODEL` | `gemini-3.5-flash-lite` | Gemini model Ask uses |
| `ASK_AI_REWORD` | `off` | `on` also lets Gemini word the answers |
| `ASK_AI_MONTHLY_LIMIT` | `1000` | Most Gemini calls a month; after that Ask uses its own rules only |
| `ASK_AI_THINKING` | (empty) | `minimal`, `low`, `medium` or `high` sets how long the model thinks; empty uses the model's default |
| `BUDGETBUDIE_VERSION` | `latest` | Image version to run |

## Remote access with Tailscale

[Tailscale](https://tailscale.com) lets your phones reach BudgetBudie from anywhere, with no ports opened on your router. Install Tailscale on the server (or in its Proxmox LXC) and run:

```bash
tailscale up
tailscale serve --bg http://127.0.0.1:3000
```

BudgetBudie is then at `https://<machine-name>.<your-tailnet>.ts.net`, with a real HTTPS certificate, for devices on your tailnet only. In the Tailscale admin console, turn on **MagicDNS** and **HTTPS Certificates** under DNS first. The first visit can take up to a minute while the certificate is issued.

- Install Tailscale on each phone and laptop. Add family members to your tailnet, or share just this machine with them from the admin console.
- Don't use `tailscale funnel`: it would put BudgetBudie on the public internet.
- Leave `APP_URL` empty unless every device uses the same address. BudgetBudie works out its address from each request, so the home-network address and the Tailscale address both work, and invite links use whichever one you're on.
- To turn it off: `tailscale serve --https=443 off`

## Backups

The `backup` container makes a full database backup every night at `BACKUP_TIME`, and once when it first starts. Each backup is one file in `BACKUP_PATH/database/`. The last result shows under **Settings → Backups** in the app.

Run a backup now:

```bash
docker compose exec backup backup-now
```

Restore a backup. This replaces all current data:

```bash
docker compose stop app
docker compose exec backup restore              # lists backups, restores the newest after you type RESTORE
docker compose exec backup restore budgetbudie-20261127-030000.dump   # or pick one
docker compose start app
```

## Receipt scanning

Tap **Add → Take photo** (or open **Receipts**) and snap the receipt. The `reader` container reads the text on your server with [RapidOCR](https://github.com/RapidAI/RapidOCR) (PP-OCRv5); nothing is sent anywhere. Reading takes a few seconds per receipt, in the background, and the receipt then waits under **Receipts → Ready to review**.

On the review screen you can fix names and amounts, add or remove items, and choose a category per item. A totals check confirms that items plus tax, service charge, discounts and rounding match the receipt total. Items in different categories are saved as separate entries, with tax and charges shared between them in proportion.

Categories are suggested from what you chose before for the same item or shop, then from a list of common Malaysian items (beras, minyak masak, RON95, Panadol…). Your corrections are remembered.

- The reader uses about 350 MB of memory and `READER_THREADS` CPU threads (default 2)
- Set `RECEIPT_READER=off` in `.env` and stop the `reader` container to turn scanning off
- Small local AI models (Qwen2.5 1.5B and 3B) were tested for reading receipts and picking categories on a 4-core CPU. They were slower and less accurate than the rules used here, so BudgetBudie doesn't use one

## Savings, debts and other currencies

- **Transfers** move money between accounts: topping up an e-wallet, saving, paying a credit card. They change both balances and never count as spending or income.
- **Pots** (tabung) live under **Plan → Pots**. A pot is money set aside inside an account, like the pots or jars in a banking app. **Add money** records a transfer into the account, and **Move money** moves it between pots in the same account. Give a pot a target and a date to see what you need to save each month and whether your recent pace is enough. Money that isn't in a pot is shown under each account.
- **Card payment pots:** set a pot's **What it's for** to a credit card. From then on, spending on that card asks **Set the money aside from**: another pot in the same account, or an account. The spending is counted once, and the same amount moves into the card's pot. The pot shows what's owed, put aside and not covered, and **Pay card** records the payment. BudgetBudie only keeps the record, so it tells you what to move in your banking app.
- **Debts** are loan or credit card accounts, shown under **Plan → Debts**. Paying one is a transfer into it. Add the monthly instalment (or a card's minimum payment) and due day to get a reminder on Home a week before, an estimated payoff date and the number of payments left. Each month is marked **Paid** once the payments in it reach the instalment, or **Unpaid** if they fall short. If interest is added, use **Update the balance** on the debt to match your statement.
- **Other currencies:** pick the currency next to the amount. BudgetBudie shows the RM value at Bank Negara Malaysia's noon rate for that day, and you can change it to the amount on your card statement. Budgets and totals always use the RM amount. An account can also be in another currency, such as a travel cash wallet in baht.
- **Trips** group travel spending. While a trip is on, new expenses and receipts start in its currency and are tagged with it. The trip page shows the total in RM, by category and by currency.

Exchange rates are fetched from `api.bnm.gov.my` the first time a currency is needed for a month, and kept in the database. Only the currency code and month are sent. With `FX_SOURCE=off`, or for a currency Bank Negara doesn't publish, BudgetBudie uses your last rate for that currency, or asks you to type the RM amount.

## Bills, reports and your data

- **Bills and repeats** live under **Plan → Bills**. Turn on "Add it automatically" for fixed amounts like Netflix, salary or a loan instalment: the entry is added on the day. Leave it off for bills that change, like TNB or water: Home shows them a week before, and **Mark paid** adds the usual amount for you to adjust. **Repeat this every month** on any entry sets one up from it.
- **Hide savings:** the eye button on Accounts (or Home) hides savings and asset balances and leaves them out of the totals, so a big number doesn't make spending feel easier. Each person chooses for themselves, and it follows you across devices. Pots still show their amounts.
- **Reports** (in the sidebar, or **Accounts → Reports**) show the last 12 months, spending by category against last month and the 3-month average, net worth at each month's end, and your most-bought items and top shops from scanned receipts.
- **Export** from **Settings → Import and export**, or the CSV button on Reports. The file opens in Excel or Google Sheets.
- **Import** a CSV from your bank's website, a spreadsheet, or a BudgetBudie export. BudgetBudie guesses the columns (date, description, debit and credit, or one amount column), shows a preview with any problems, skips entries you already have, and suggests categories from the shop names. Nothing is saved until you confirm.

## Can I afford it? and your priorities

**Can I afford it?** (from the Priorities card on Home) answers "can I buy this, and when?". Type the price and, if you like, the date you want it by. It tells you whether you can pay now from everyday money, whether savings can cover it without touching your emergency fund, or how much to put aside from each salary and the month you'll have it. If it doesn't fit, it suggests a few optional categories to trim. **Save for this in a pot** opens a pot form already filled in.

Everything is plain arithmetic on your own data, done on your server, with no AI involved, and **How this is worked out** shows every figure:

- **A typical month:** your income and spending over the last 6 full months, ignoring the highest and lowest. Yearly bills are spread over 12 months. Until there are 3 full months of entries, it uses your repeating bills plus your day-to-day spending so far, so set up your salary and fixed bills under **Plan → Bills**.
- **Free each month:** income minus spending, loan instalments and regular transfers into savings.
- **Free to spend now:** bank, cash and e-wallet balances, minus the bills and payments due before payday and your usual day-to-day spending until then.

**Your priorities** (on Home) list where spare money should go, always in this order: overdue payments, a starter emergency fund of one month of essentials, credit card balances (highest interest first), the full emergency fund, goals behind schedule, then everything else.

To make the advice accurate:

- Tick **Essential** on categories you can't easily cut (**Settings → Categories**). Groceries, utilities, transport, health, school and insurance start ticked.
- Set your **payday** and **emergency fund size** under **Settings → Household**. Without a payday, the day your repeating salary arrives is used.
- Tick **This is my emergency fund** on a pot.
- Add the interest rate to credit cards and loans, and add yearly costs like road tax or insurance as yearly bills.
- Give uncategorised spending a category. Home shows how many need one.

It respects privacy like the rest of the app: family members' private accounts aren't counted, and if you hide savings, they're left out of the answer. It helps with budgeting, saving and debt, not investments.

## Ask

**Ask** (in the menu, and the **Ask** button at the top on phones) lets you type questions in your own words, in English, Malay or a mix of both. It answers:

- **Can I afford it?** "Can I afford a RM 3,500 laptop?", "nak beli motor RM15k sebelum Raya, cukup tak?"
- **Free to spend:** "how much free money do I have?", "berapa duit aku boleh guna sampai gaji?"
- **What comes first:** "what should I pay off first?", "hutang mana patut saya bayar dulu?"
- **Where the money went:** "where did my money go this month?", "ke mana duit saya bulan lepas?"
- **Goals and debts:** "am I on track with my goals?", "berapa baki pinjaman kereta saya?"

Follow-ups work too: after a price question, "what about by June?" or "kalau RM 2,000?" keeps the rest. Each answer shows how the question was read, so a wrong reading is easy to spot.

The question is read with plain rules (amounts like "RM3.5k" or "seribu lima ratus", dates like "bulan depan", "hujung tahun" or "by Raya"), and the answers come from the same calculations as Can I afford it?. By default no AI is used. Answers can be in English or Malay; **Auto** replies in the language of the question. The conversation stays in the browser tab and is gone when you close it. Investment questions get a polite "budgeting, saving and debt only".

A small local AI model was tested to word the answers and read harder questions; see [bench/llm/RESULTS.md](bench/llm/RESULTS.md). It was accurate but too heavy for a small home server, so Ask can use Google Gemini instead.

### Ask with Gemini (optional)

Ask can use Google Gemini for two jobs, and only these:

1. **Reading questions its rules can't.** When a question doesn't match any rule, Gemini says what kind of question it is and picks out the price, date and item. BudgetBudie then works out the answer as usual. A price is only used if it's in the question.
2. **Wording answers** (only with `ASK_AI_REWORD=on`). Gemini turns the answer into a natural reply in English or Malay: the direct answer first, then what matters most in the details. Every number in its reply must already be in the answer, or the plain answer is shown instead.

Each answer says when Gemini was used, and a worded answer has a link to show the plain one. If Gemini is slow, failing or out of calls for the month, Ask answers with its rules as usual.

**What is sent to Google:** the question (and for follow-ups, how the last one was read). With `ASK_AI_REWORD=on`, also the answer's title, sentences and details, which include amounts and can include goal, debt or category names. Your entries, accounts and the rest of your data are never sent. Use a **paid** API key: Google says it doesn't use paid-tier content to improve its products, but it does use free-tier content.

To turn it on:

1. In [Google AI Studio](https://aistudio.google.com), set up billing for the API and create an API key. A Google AI Pro or Ultra plan comes with monthly API credits you can claim there.
2. On the server, add to `.env` (keep the file readable only by root, e.g. `chmod 600 .env`):
   ```
   ASK_AI=gemini
   GEMINI_API_KEY=your-key
   ```
   Add `ASK_AI_REWORD=on` to have answers worded too.
3. Restart: `docker compose up -d`.

**Settings → Ask** shows whether it's on and how many calls were made this month. A question costs a fraction of a US cent with the default model; check Google's price list for the current rates.

## Ask Claude about your budget (MCP)

BudgetBudie has a built-in [MCP](https://modelcontextprotocol.io) server, so Claude Code (or another assistant that supports MCP over HTTP) can read your data and answer questions like "how much did we spend on groceries last month?" or "which debts are unpaid this month?".

1. In BudgetBudie, open **Settings → Claude access**, ideally from the Tailscale address so the token travels over HTTPS.
2. Create a token. It's shown once, together with the command to run, which looks like this:

   ```bash
   claude mcp add --transport http --scope user budgetbudie https://budgetbudie.your-tailnet.ts.net/api/mcp --header "Authorization: Bearer bb_..."
   ```

3. Start a new Claude Code session and ask away.

It's **read-only** and acts as you: family members' private accounts stay private, and if you hide savings, they stay hidden. Tools cover the overview, accounts, transaction search, month summaries with budgets, debts, goals, bills, trips, trends and top shops, plus **check_affordability** and **get_priorities**, which give Claude the same exact numbers as the app. Revoke a token from the same page; changing your password, or an owner resetting it, revokes them all.

What Claude reads becomes part of your conversation with it, like anything you paste in. The server needs to be reachable from the computer running the assistant (home network or Tailscale), so claude.ai on the web or phone can't use it unless BudgetBudie is on the public internet, which isn't recommended.

## Install on your phone

Open BudgetBudie at its Tailscale address (see below), then:

- **iPhone:** Safari → Share → **Add to Home Screen**
- **Android:** Chrome → menu → **Install app** (or **Add to Home screen**)

It opens full screen like an app, with shortcuts to Add expense and Scan receipt on Android. Installing needs HTTPS, which is why it uses the Tailscale address rather than the home-network one. Your data is never stored on the phone: if the server can't be reached, you see a page saying so.

## Family and sharing

The owner invites people from **Settings → Family**. Each invite is a link that works once and expires after 48 hours, so no email server is needed.

- Everything starts as **Only me**. Tick "Share with household" on an account, budget, goal, trip or single entry to share it.
- Entries in a shared account are visible to everyone in the household.
- A shared budget counts everyone's spending in its category and shows a total per person. The entries themselves stay private unless shared.
- **Adult members** can add entries, accounts and budgets. **Viewers** can only see what's shared.

## Reset a forgotten password

The owner can reset a family member's password from **Settings → Family**. If the owner forgets theirs, run this on the server:

```bash
docker compose exec app reset-password you@example.com
```

This prints a temporary password and signs that person out everywhere. Sign in with it, then change it in Settings.

## Updating

```bash
docker compose pull
docker compose up -d
```

`BUDGETBUDIE_VERSION` in `.env` picks the version: `latest` follows every change on `main`, `1` stays on 1.x releases, and `1.0.0` pins one release. Images are published for Intel/AMD (amd64) and ARM (arm64), so a Raspberry Pi 4 or 5 works too.

Database changes are applied automatically when the app starts. Take a backup first with `docker compose exec backup backup-now`.

## Privacy

- Your data stays in the database and folders on your server
- No telemetry, no tracking, no calls home. The one outside request is for exchange rates, which sends only a currency code and month to Bank Negara Malaysia, and can be turned off with `FX_SOURCE=off`
- Ask can use Google Gemini only if you turn it on (`ASK_AI=gemini`); see [what is sent](#ask-with-gemini-optional)
- Fonts are bundled with the app, so pages don't load anything from Google or other sites
- Passwords are hashed with Argon2id; sessions and access tokens are stored as hashes

## Development

```bash
npm install
docker run -d --name budgetbudie-dev-db -p 5432:5432 \
  -e POSTGRES_USER=budgetbudie -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=budgetbudie postgres:16-alpine
DATABASE_URL=postgres://budgetbudie:dev@localhost:5432/budgetbudie npm run dev
```

- `npm run typecheck` and `npm test` check the code
- After changing `src/db/schema.ts`, run `npm run db:generate` to create a migration in `drizzle/`

Built with Next.js, React, Tailwind CSS, Drizzle ORM and PostgreSQL.

## Roadmap

1. **Foundation** (done): self-hosting, accounts, expenses and income, backups
2. **Family** (done): invite members, roles, private-by-default sharing, monthly budgets, alerts
3. **Receipts** (done): photo and PDF upload, read on your own server, review screen, category suggestions that learn
4. **Savings and debt** (done): transfers, savings goals, loans and cards, multiple currencies, trips
5. **Release** (done): reports, CSV export and import, recurring bills, Tailscale access, install to phone home screen, 1.0

Ideas for later: budget templates, more receipt formats, notifications to your phone.

## License

[MIT](LICENSE)
