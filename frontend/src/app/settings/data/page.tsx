import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { DataView } from "@/components/views/settings-views";

export const metadata: Metadata = { title: "Your data" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <DataView />
    </ClientOnly>
  );
}
