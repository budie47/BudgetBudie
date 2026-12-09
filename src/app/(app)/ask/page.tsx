import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { suggestions } from "@/lib/ask-words";
import { requireUser } from "@/lib/auth";
import { AskChat } from "./ask-chat";

export const metadata: Metadata = { title: "Ask" };

export default async function AskPage() {
  const { user } = await requireUser();
  return (
    <>
      <PageHeader title="Ask" />
      <AskChat userId={user.id} suggestions={{ en: suggestions("en"), ms: suggestions("ms") }} />
    </>
  );
}
