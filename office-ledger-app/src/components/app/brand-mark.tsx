import Link from "next/link";

export function BrandMark({ compact = false, href = "/" }: { compact?: boolean; href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-3 rounded-2xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#aaddee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111122]">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#083344_0%,#155e75_45%,#22c55e_100%)] text-lg font-black text-white shadow-[0_18px_40px_-18px_rgba(21,94,117,0.8)]">
        OL
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-[700] tracking-[-0.04em] text-[#10c6a8]">Office Ledger</span>
          <span className="text-xs font-semibold uppercase tracking-[0.28em] text-[#9fb3ae]">
            Multi-office ops
          </span>
        </span>
      )}
    </Link>
  );
}
