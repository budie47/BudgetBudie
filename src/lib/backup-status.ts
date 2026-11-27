import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

export type BackupStatus = {
  ok: boolean;
  finishedAt: string;
  file?: string;
  sizeBytes?: number;
  kept?: number;
  message?: string;
};

/** Reads the status file the backup container writes after every run. */
export async function getBackupStatus(): Promise<BackupStatus | null> {
  const dir = process.env.BACKUP_DIR ?? "/backups";
  try {
    const raw = await readFile(path.join(dir, "status.json"), "utf8");
    return JSON.parse(raw) as BackupStatus;
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
