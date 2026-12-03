import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { SessionView } from "@/components/views/detail-views";

export const metadata: Metadata = { title: "Session" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <SessionView />
    </ClientOnly>
  );
}
