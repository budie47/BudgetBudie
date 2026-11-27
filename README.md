# BudgetBudie

A self-hosted family budgeting app. Track spending and income from any device. It runs in Docker on your own server, so your financial data stays at home.

> **Status:** early development (phase 3 of 5). Expect changes before 1.0.

## What it does today

- Setup wizard that creates your household and owner account
- Accounts: bank, cash, e-wallet, credit card and savings, with balances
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
- Nightly database backups to any folder or network share, with a restore command
- Works on phones, tablets and desktops, in light and dark mode

Coming next: savings goals and debts, multiple currencies, reports. See the [roadmap](#roadmap).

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
| `APP_URL` | (empty) | Set to your HTTPS address once you have one |
| `DATA_PATH` | `./data` | Database and receipt files |
| `BACKUP_PATH` | `./backups` | Where backups are written. Use a different disk or a network share |
| `BACKUP_TIME` | `03:00` | Daily backup time, 24-hour clock |
| `BACKUP_KEEP_DAYS` | `14` | Backups older than this are deleted |
| `BUDGETBUDIE_VERSION` | `latest` | Image version to run |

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

## Family and sharing

The owner invites people from **Settings → Family**. Each invite is a link that works once and expires after 48 hours, so no email server is needed.

- Everything starts as **Only me**. Tick "Share with household" on an account, budget or single entry to share it.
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
- No telemetry, no tracking, no calls home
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
4. **Savings and debt:** transfers, savings goals, loans and cards, multiple currencies, trips
5. **Release:** reports, CSV export, recurring bills, Tailscale access, install to phone home screen, 1.0

## License

[MIT](LICENSE)
