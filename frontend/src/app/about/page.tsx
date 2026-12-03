import type { Metadata } from "next";
import { PageSkeleton } from "@/components/attune/states";
import { ClientOnly } from "@/components/shell/client-only";
import { AboutView } from "@/components/views/about-view";

export const metadata: Metadata = {
  title: "About, accessibility and privacy",
  description: "Attune's accessibility statement, privacy notice, how it works, and credits.",
};

export default function Page() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <AboutView />
    </ClientOnly>
  );
}
