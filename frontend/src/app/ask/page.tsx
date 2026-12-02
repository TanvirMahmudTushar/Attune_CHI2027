import type { Metadata } from "next";
import { PageSkeleton } from "@/components/pace/states";
import { ClientOnly } from "@/components/shell/client-only";
import { AskView } from "@/components/views/ask-view";

export const metadata: Metadata = { title: "Ask Pace" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <AskView />
    </ClientOnly>
  );
}
