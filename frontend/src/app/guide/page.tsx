import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { GuideView } from "@/components/views/guide-view";

export const metadata: Metadata = { title: "Guide" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <GuideView />
    </ClientOnly>
  );
}
