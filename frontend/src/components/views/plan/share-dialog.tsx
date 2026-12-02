"use client";

import { CalendarPlus, Check, Copy, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";
import { announce } from "@/lib/announce";
import { shareUrl } from "@/lib/share";
import { formatDay } from "@/lib/time";
import { toast } from "@/lib/toast";

export async function downloadCalendar(uids: string[], filename = "my-chi-plan.ics") {
  try {
    const blob = await api.postBlob("/v1/export/ics", { uids });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    announce("Calendar file downloaded.");
  } catch (err) {
    toast((err as Error).message || "Could not create the calendar file.");
  }
}

function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    // Loaded only when someone opens this dialog: keeps the app itself small.
    void import("qrcode").then((QR) =>
      QR.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }).then((svg) => {
        if (alive) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      }),
    );
    return () => {
      alive = false;
    };
  }, [text]);
  return (
    <div className="mx-auto grid size-52 place-items-center rounded-2xl bg-white p-3 shadow-[0_0_60px_-10px_oklch(0.72_0.19_292/60%)]">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={184} height={184} alt="QR code for the share link. Scan it with another phone's camera." />
      ) : (
        <span className="size-full animate-pulse rounded-lg bg-black/10" aria-hidden />
      )}
    </div>
  );
}

export function ShareDialog({ day, uids }: { day: string; uids: string[] }) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      announce("Link copied.");
    } catch {
      toast("Could not copy. Select the link and copy it yourself.");
    }
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        setCopied(false);
        if (open) {
          setUrl(shareUrl({ day, uids }));
          setCanShare(typeof navigator.share === "function");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Share2 aria-hidden /> Share
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">Share your {formatDay(day, "long")} plan</DialogTitle>
          <DialogDescription>
            The link holds only the sessions in this plan, inside the link itself: it is not stored anywhere. It is also a backup if your browser clears its storage.
          </DialogDescription>
        </DialogHeader>
        {url && <Qr text={url} />}
        <label className="text-sm font-medium" htmlFor="share-url">
          Link
        </label>
        <input
          id="share-url"
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3 font-mono text-xs text-muted-foreground"
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void copy()}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy link"}
          </Button>
          {canShare && (
            <Button
              variant="outline"
              onClick={() => void navigator.share({ title: `My CHI plan for ${formatDay(day, "long")}`, url }).catch(() => undefined)}
            >
              <Share2 aria-hidden /> Share…
            </Button>
          )}
          <Button variant="outline" onClick={() => void downloadCalendar(uids)}>
            <CalendarPlus aria-hidden /> Add to calendar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
