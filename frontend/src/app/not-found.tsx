import { Compass } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="glass mx-auto mt-10 max-w-lg rounded-3xl px-6 py-14 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/6">
        <Compass aria-hidden className="size-6 text-violet" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">This page is not here</h1>
      <p className="mt-2 text-muted-foreground">The link may be old, or the session may have moved. Your plan is safe.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button asChild>
          <Link href="/">Go to Now</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/explore">Explore the programme</Link>
        </Button>
      </div>
    </div>
  );
}
