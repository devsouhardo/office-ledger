import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/utils";

export function BrandMark({
  compact = false,
  href = "/",
  className,
}: {
  compact?: boolean;
  href?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-1 rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2",
        className,
      )}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center">
        <Image
          src="/office-ledger-icon.png"
          alt=""
          width={44}
          height={44}
          className="h-11 w-11 object-contain"
          priority={href === "/"}
        />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-sm font-semibold tracking-tight text-current">
            Office Ledger
          </span>
        </span>
      )}
    </Link>
  );
}
