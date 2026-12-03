"use client";

import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";

/**
 * Share a public programme page: the phone's own share sheet where there is one, otherwise the
 * link is copied. Only the page address is shared, never anything personal.
 */
export function ShareLink({ title, path, size = "sm" }: { title: string; path: string; size?: "sm" | "default" }) {
  const share = async () => {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({ title, text: `${title} at CHI`, url });
        return;
      } catch (err) {
        if ((err as DOMException).name === "AbortError") return; // the person closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied.");
    } catch {
      toast("Could not copy the link.");
    }
  };
  return (
    <Button variant="outline" size={size} onClick={() => void share()}>
      <Share2 aria-hidden /> Share
    </Button>
  );
}
