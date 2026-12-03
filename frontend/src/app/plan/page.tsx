import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { PlanView } from "@/components/views/plan/plan-view";

export const metadata: Metadata = { title: "My plan" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <PlanView />
    </ClientOnly>
  );
}
