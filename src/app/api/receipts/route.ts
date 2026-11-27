import { db } from "@/db";
import { receipts } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { MAX_RECEIPT_BYTES, detectFileType, storeReceiptFile } from "@/lib/receipts";

export const dynamic = "force-dynamic";
const MAX_FILES = 10;

function error(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

/** Uploads one or more receipt photos or PDFs and queues them for reading. */
export async function POST(request: Request) {
  const current = await getCurrentUser();
  if (!current) return error(401, "Sign in again to upload receipts.");
  if (current.user.role === "viewer") return error(403, "Viewers can't upload receipts.");

  // Uploads must come from this app's own pages.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return error(403, "Upload refused.");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return error(400, "Couldn't read the upload. Try again.");
  }
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return error(400, "Choose a photo or PDF of a receipt.");
  if (files.length > MAX_FILES) return error(400, `Upload up to ${MAX_FILES} receipts at a time.`);

  const ids: string[] = [];
  for (const file of files) {
    if (file.size > MAX_RECEIPT_BYTES) return error(413, `${file.name} is larger than 20 MB.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectFileType(bytes);
    if (!type) return error(415, `${file.name} isn't a photo (JPEG, PNG, WebP, HEIC) or PDF.`);
    const filePath = await storeReceiptFile(current.household.id, bytes, type.ext);
    const [row] = await db
      .insert(receipts)
      .values({
        householdId: current.household.id,
        uploadedBy: current.user.id,
        filePath,
        mimeType: type.mime,
        sizeBytes: bytes.length,
      })
      .returning({ id: receipts.id });
    ids.push(row.id);
  }
  return Response.json({ ids });
}
