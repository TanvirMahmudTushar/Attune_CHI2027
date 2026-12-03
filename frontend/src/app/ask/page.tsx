import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { AskView } from "@/components/views/ask-view";

export const metadata: Metadata = { title: "Ask Attune" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <AskView />
    </ClientOnly>
  );
}
