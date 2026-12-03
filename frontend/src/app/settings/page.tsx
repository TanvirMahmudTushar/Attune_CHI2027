import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { SettingsView } from "@/components/views/settings-views";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <SettingsView />
    </ClientOnly>
  );
}
