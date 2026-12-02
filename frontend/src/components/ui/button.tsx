import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// Sizes keep touch targets at 44 px by default (WCAG 2.2 target size, comfortably above AA).
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-xl border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all duration-200 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none active:not-aria-[haspopup]:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[0_0_0_1px_oklch(1_0_0/12%),0_10px_30px_-10px_oklch(1_0_0/45%)] hover:bg-white hover:shadow-[0_0_0_1px_oklch(1_0_0/20%),0_14px_40px_-10px_oklch(1_0_0/60%)]",
        aurora:
          "text-white bg-[linear-gradient(110deg,oklch(0.58_0.2_292),oklch(0.62_0.15_250)_55%,oklch(0.66_0.13_200))] shadow-[inset_0_1px_0_oklch(1_0_0/25%),0_10px_34px_-10px_oklch(0.6_0.2_290/70%)] hover:brightness-110",
        outline:
          "glass text-foreground hover:bg-white/8 hover:border-white/20 aria-expanded:bg-white/8",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-white/11 aria-expanded:bg-white/11",
        ghost:
          "text-muted-foreground hover:bg-white/6 hover:text-foreground aria-expanded:bg-white/6 aria-expanded:text-foreground",
        destructive:
          "bg-destructive/15 text-[oklch(0.82_0.12_22)] border-destructive/30 hover:bg-destructive/25",
        link: "text-foreground underline underline-offset-4 decoration-white/30 hover:decoration-white",
      },
      size: {
        default: "h-11 gap-2 px-4",
        xs: "h-8 gap-1 rounded-lg px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-9 gap-1.5 rounded-lg px-3 text-[0.82rem] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 gap-2 px-6 text-[0.95rem]",
        icon: "size-11",
        "icon-xs": "size-8 rounded-lg [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-9 rounded-lg",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
