import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const badgeVariants = cva(
  "group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
        glass: "border-white/10 bg-white/5 text-muted-foreground",
        calm: "border-[oklch(0.86_0.15_165/30%)] bg-[oklch(0.86_0.15_165/10%)] text-[oklch(0.9_0.1_165)]",
        warn: "border-[oklch(0.84_0.15_75/32%)] bg-[oklch(0.84_0.15_75/11%)] text-[oklch(0.9_0.11_80)]",
        danger: "border-[oklch(0.72_0.19_22/35%)] bg-[oklch(0.72_0.19_22/13%)] text-[oklch(0.85_0.11_22)]",
        accent: "border-[oklch(0.72_0.19_292/35%)] bg-[oklch(0.72_0.19_292/13%)] text-[oklch(0.88_0.09_292)]",
        sky: "border-[oklch(0.8_0.13_228/32%)] bg-[oklch(0.8_0.13_228/11%)] text-[oklch(0.9_0.08_228)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
