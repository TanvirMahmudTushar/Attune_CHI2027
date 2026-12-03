"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/** Attune is always dark, so the toaster is too. Toasts stay 10 s so there is time to press Undo. */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      duration={10_000}
      icons={{
        success: <CircleCheckIcon className="size-4 text-mint" />,
        info: <InfoIcon className="size-4 text-sky" />,
        warning: <TriangleAlertIcon className="size-4 text-amber" />,
        error: <OctagonXIcon className="size-4 text-rose" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "oklch(0.16 0.008 275 / 0.92)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "oklch(1 0 0 / 0.12)",
          "--border-radius": "1rem",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast backdrop-blur-xl !shadow-[0_20px_60px_-20px_black]",
          actionButton: "!bg-white !text-black !font-semibold !rounded-lg !h-8 !px-3",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
