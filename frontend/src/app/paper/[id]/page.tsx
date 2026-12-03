import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { PaperView } from "@/components/views/detail-views";

export const metadata: Metadata = { title: "Paper" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <PaperView />
    </ClientOnly>
  );
}
