import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { ExplainView } from "@/components/views/explain-view";

export const metadata: Metadata = { title: "Explain a paper" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <ExplainView />
    </ClientOnly>
  );
}
