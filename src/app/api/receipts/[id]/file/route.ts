import { readFile } from "node:fs/promises";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/queries";
import { getVisibleReceipt, receiptFullPath } from "@/lib/receipts";

export const dynamic = "force-dynamic";

/** Serves a receipt photo or PDF to people allowed to see it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const current = await getCurrentUser();
  if (!current) return new Response("Not found", { status: 404 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  const receipt = await getVisibleReceipt(current.household.id, current.user.id, id);
  const full = receipt ? receiptFullPath(receipt.filePath) : null;
  if (!receipt || !full) return new Response("Not found", { status: 404 });
  try {
    const bytes = await readFile(full);
    return new Response(bytes, {
      headers: {
        "Content-Type": receipt.mimeType,
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, max-age=86400",
        "Content-Disposition": `inline; filename="receipt-${receipt.id.slice(0, 8)}.${full.split(".").pop()}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("The file is missing from the server.", { status: 410 });
  }
}
