# BudgetBudie

A self-hosted family budgeting app. Track spending and income from any device. It runs in Docker on your own server, so your financial data stays at home.

> **Status:** early development (phase 4 of 5). Expect changes before 1.0.

## What it does today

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
- Savings goals with a target date, progress, and what you need to save each month
- Debts: car loan, housing loan, PTPTN, personal loans and credit cards, with due-date reminders and an estimated payoff date
- Spending abroad: enter the amount in THB, SGD or any of 27 currencies and see it in RM, using Bank Negara Malaysia's daily rate or the amount on your card statement
- Trips that group travel spending, with a trip budget, and fill in the local currency while you're away
- Nightly database backups to any folder or network share, with a restore command
- Works on phones, tablets and desktops, in light and dark mode

Coming next: reports, CSV export, recurring bills and remote access. See the [roadmap](#roadmap).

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
- **Savings goals** live under **Plan → Savings**. A goal has a target, an optional date, and the account where its money is kept. **Add money** records a transfer into that account tagged with the goal. The goal shows what you need to save each month and whether your recent pace is enough.
- **Debts** are loan or credit card accounts, shown under **Plan → Debts**. Paying one is a transfer into it. Add the monthly instalment and due day to get a reminder on Home a week before, and an estimated payoff date. If interest is added, use **Update the balance** on the debt to match your statement.
- **Other currencies:** pick the currency next to the amount. BudgetBudie shows the RM value at Bank Negara Malaysia's noon rate for that day, and you can change it to the amount on your card statement. Budgets and totals always use the RM amount. An account can also be in another currency, such as a travel cash wallet in baht.
- **Trips** group travel spending. While a trip is on, new expenses and receipts start in its currency and are tagged with it. The trip page shows the total in RM, by category and by currency.

Exchange rates are fetched from `api.bnm.gov.my` the first time a currency is needed for a month, and kept in the database. Only the currency code and month are sent. With `FX_SOURCE=off`, or for a currency Bank Negara doesn't publish, BudgetBudie uses your last rate for that currency, or asks you to type the RM amount.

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

Database changes are applied automatically when the app starts. Take a backup first with `docker compose exec backup backup-now`.

## Privacy

- Your data stays in the database and folders on your server
- No telemetry, no tracking, no calls home. The one outside request is for exchange rates, which sends only a currency code and month to Bank Negara Malaysia, and can be turned off with `FX_SOURCE=off`
- Fonts are bundled with the app, so pages don't load anything from Google or other sites
- Passwords are hashed with Argon2id; sessions are stored as hashes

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
5. **Release:** reports, CSV export, recurring bills, Tailscale access, install to phone home screen, 1.0

## License

[MIT](LICENSE)
