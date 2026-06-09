import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)] focus:ring-offset-1",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-[var(--color-primary-solid)] text-[var(--color-primary-foreground)] shadow",
        secondary:
          "border-transparent bg-[var(--color-secondary)] text-[var(--color-secondary-foreground)]",
        destructive:
          "border-transparent bg-[var(--color-danger)] text-[var(--color-danger-foreground)] shadow",
        outline:
          "border-[var(--color-border)] text-[var(--color-foreground)]",
        success:
          "badge-success",
        warning:
          "badge-warning",
        caution:
          "badge-caution",
        danger:
          "badge-danger",
        info:
          "badge-info",
        muted:
          "badge-muted",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
