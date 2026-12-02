import type { Metadata } from "next";
import { PageSkeleton } from "@/components/pace/states";
import { ClientOnly } from "@/components/shell/client-only";
import { TopicView } from "@/components/views/detail-views";

export const metadata: Metadata = { title: "Topic" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <TopicView />
    </ClientOnly>
  );
}
