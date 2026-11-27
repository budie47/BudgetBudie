import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo, Wordmark } from "@/components/logo";
import { isSetupComplete } from "@/lib/auth";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "Set up" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (await isSetupComplete()) redirect("/login");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-8 px-4 py-10 sm:py-16">
      <div className="flex items-center gap-3">
        <Logo />
        <Wordmark />
      </div>
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Set up your household</h1>
        <p className="text-muted">
          This creates your household and your owner account on this server. Your data stays here. You can invite
          family members later.
        </p>
      </div>
      <SetupForm />
    </main>
  );
}
