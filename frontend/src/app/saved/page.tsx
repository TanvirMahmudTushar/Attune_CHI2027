import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { SavedView } from "@/components/views/saved-view";

export const metadata: Metadata = { title: "Reading list" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <SavedView />
    </ClientOnly>
  );
}
