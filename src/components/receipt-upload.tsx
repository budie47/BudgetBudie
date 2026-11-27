"use client";

import { Camera, FileUp, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

// Listing types explicitly, without HEIC, makes iPhones convert their HEIC
// photos to JPEG before uploading.
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

export function ReceiptUpload({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    for (const f of Array.from(list)) form.append("files", f);
    try {
      const res = await fetch("/api/receipts", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { ids?: string[]; error?: string };
      if (!res.ok || !data.ids) throw new Error(data.error ?? "Upload failed. Try again.");
      router.push(data.ids.length === 1 ? `/receipts/${data.ids[0]}` : "/receipts?uploaded=1");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Try again.");
      setBusy(false);
    } finally {
      if (cameraRef.current) cameraRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={`grid gap-2 ${compact ? "grid-cols-2" : "sm:grid-cols-2"}`}>
        <button type="button" className="btn-primary py-3" disabled={busy} onClick={() => cameraRef.current?.click()}>
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Camera size={18} aria-hidden="true" />}
          {busy ? "Uploading…" : "Take photo"}
        </button>
        <button type="button" className="btn-ghost py-3" disabled={busy} onClick={() => fileRef.current?.click()}>
          <FileUp size={18} aria-hidden="true" /> Upload photo or PDF
        </button>
      </div>
      <input
        ref={cameraRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-label="Take a photo of a receipt"
        onChange={(e) => upload(e.target.files)}
      />
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Upload receipt photos or PDFs"
        onChange={(e) => upload(e.target.files)}
      />
      {error ? (
        <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-sm font-medium text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}
