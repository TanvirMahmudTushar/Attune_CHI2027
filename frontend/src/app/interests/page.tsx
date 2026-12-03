import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { InterestsView } from "@/components/views/interests-view";

export const metadata: Metadata = { title: "Your interests" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <InterestsView />
    </ClientOnly>
  );
}
