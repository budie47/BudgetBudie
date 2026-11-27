import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./index";

// Runs pending migrations at startup. Retries while the database is still
// starting so the app container can come up in any order.
export async function runMigrations() {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query("select 1");
      break;
    } catch (err) {
      if (attempt >= 30) throw err;
      console.log(`[budgetbudie] waiting for database (attempt ${attempt})`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  await migrate(db, { migrationsFolder });
  console.log("[budgetbudie] database is up to date");
}
