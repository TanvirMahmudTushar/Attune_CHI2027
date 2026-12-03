"use client";

import { Download, HardDrive, Share, Smartphone } from "lucide-react";
import { Spotlight } from "@/components/attune/spotlight";
import { Button } from "@/components/ui/button";
import { isIOS, useInstall, usePersistence } from "@/lib/device";
import { toast } from "@/lib/toast";

/** Ways to keep a plan made weeks before CHI: durable storage, the Home Screen, a share link. */
export function KeepSafe() {
  const { state, request } = usePersistence();
  const { canInstall, standalone, install } = useInstall();
  const ios = isIOS();

  return (
    <Spotlight className="divide-y divide-white/6 p-5 sm:p-6">
      <div className="flex flex-col gap-3 pb-5 sm:flex-row sm:items-center">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/6">
          <HardDrive aria-hidden className="size-5 text-sky" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">Protect from automatic clearing</p>
          <p className="mt-0.5 text-sm text-muted-foreground" role="status">
            {state === "persisted" && "Done. This browser will not clear Attune's data on its own."}
            {state === "best-effort" && "The browser may clear Attune's data if space runs low or after weeks without a visit."}
            {state === "unsupported" && "This browser cannot promise to keep data. Use a share link or export as a backup."}
          </p>
        </div>
        {state === "best-effort" && (
          <Button
            variant="outline"
            onClick={async () => {
              const ok = await request();
              toast(ok ? "Your data is now protected on this device." : "The browser said no. Adding Attune to your Home Screen helps.");
            }}
          >
            Protect my data
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/6">
          <Smartphone aria-hidden className="size-5 text-mint" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">Put Attune on your Home Screen</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {standalone
              ? "Attune is installed. It opens like an app and works offline."
              : ios
                ? "In Safari, press Share, then “Add to Home Screen”. On iPhone this also stops Safari clearing your plan after 7 days."
                : canInstall
                  ? "It opens like an app, works offline and keeps your data longer."
                  : "Use your browser's menu to install or add Attune to your Home Screen."}
          </p>
        </div>
        {!standalone && canInstall && (
          <Button
            variant="outline"
            onClick={async () => {
              if (await install()) toast("Attune is installed.");
            }}
          >
            <Download aria-hidden /> Install Attune
          </Button>
        )}
        {!standalone && ios && <Share aria-hidden className="size-5 shrink-0 text-muted-foreground max-sm:hidden" />}
      </div>
    </Spotlight>
  );
}
