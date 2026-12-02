import type { Metadata } from "next";
import { PageSkeleton } from "@/components/pace/states";
import { ClientOnly } from "@/components/shell/client-only";
import { NowView } from "@/components/views/now-view";

export const metadata: Metadata = { title: "Now" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <NowView />
    </ClientOnly>
  );
}
