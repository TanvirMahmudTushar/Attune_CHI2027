import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { EnergyView } from "@/components/views/energy-view";

export const metadata: Metadata = { title: "Your energy" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <EnergyView />
    </ClientOnly>
  );
}
