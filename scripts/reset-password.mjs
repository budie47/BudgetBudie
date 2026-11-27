// Sets a new temporary password for a user and signs them out everywhere.
// Usage (on the server): docker compose exec app reset-password you@example.com
import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import pg from "pg";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email) {
  console.error("Usage: reset-password <email>");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query("select id, name from users where email = $1", [email]);
  if (!rows.length) {
    const all = await client.query("select email from users order by created_at");
    console.error(`No user with email ${email}. Users: ${all.rows.map((r) => r.email).join(", ") || "none"}`);
    process.exit(1);
  }
  const temporary = randomBytes(9).toString("base64url");
  const passwordHash = await hash(temporary, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await client.query("update users set password_hash = $1 where id = $2", [passwordHash, rows[0].id]);
  await client.query("delete from sessions where user_id = $1", [rows[0].id]);
  console.log(`Temporary password for ${rows[0].name} (${email}): ${temporary}`);
  console.log("Sign in with it, then change it in Settings.");
} finally {
  await client.end();
}
