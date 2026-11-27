export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SKIP_MIGRATIONS !== "1") {
    const { runMigrations } = await import("./db/migrate");
    await runMigrations();
    const { startReceiptWorker } = await import("./lib/receipt-worker");
    startReceiptWorker();
    const { startRecurringWorker } = await import("./lib/recurring");
    startRecurringWorker();
  }
}
