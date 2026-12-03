import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { ExploreView } from "@/components/views/explore-view";

export const metadata: Metadata = { title: "Explore" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <ExploreView />
    </ClientOnly>
  );
}
