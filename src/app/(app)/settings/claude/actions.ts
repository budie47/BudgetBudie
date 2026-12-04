"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/form-bits";
import { createApiToken, getApiTokens, MAX_TOKENS, revokeApiToken } from "@/lib/api-tokens";
import { requireUser } from "@/lib/auth";

export async function createAccessToken(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await requireUser();
  const name = String(formData.get("name") ?? "").trim() || "Claude";
  if (name.length > 60) return { error: "Use a shorter name.", fieldErrors: { name: "60 characters at most." } };
  if ((await getApiTokens(user.id)).length >= MAX_TOKENS) {
    return { error: `You have ${MAX_TOKENS} tokens already. Revoke one you no longer use first.` };
  }
  const token = await createApiToken(user.id, name);
  revalidatePath("/settings/claude");
  return { ok: `Token "${name}" created. Copy it now: it won't be shown again.`, data: { token } };
}

export async function revokeAccessToken(formData: FormData) {
  const { user } = await requireUser();
  await revokeApiToken(user.id, String(formData.get("id") ?? ""));
  revalidatePath("/settings/claude");
}
