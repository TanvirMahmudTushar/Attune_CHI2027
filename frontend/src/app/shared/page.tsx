import type { Metadata } from "next";
import { PageSkeleton } from "@/components/pace/states";
import { ClientOnly } from "@/components/shell/client-only";
import { SharedView } from "@/components/views/shared-view";

export const metadata: Metadata = { title: "Shared plan" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <SharedView />
    </ClientOnly>
  );
}
