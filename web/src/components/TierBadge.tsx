import type { TierLetter } from "../data/types";

const TIER_CLASSES: Record<TierLetter, string> = {
  "S+": "bg-[#7F1D1D] text-[#FEE2E2] border-[#EF4444]",
  S: "bg-[#78350F] text-[#FEF3C7] border-[#F59E0B]",
  A: "bg-[#4C1D95] text-[#EDE9FE] border-[#8B5CF6]",
  B: "bg-[#1E3A8A] text-[#DBEAFE] border-[#3B82F6]",
  C: "bg-[#1E293B] text-[#CBD5E1] border-[#64748B]",
  D: "bg-[#0F172A] text-[#94A3B8] border-[#475569]",
};

export function TierBadge({
  tier,
  className = "",
}: {
  tier: TierLetter;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-md border px-1.5 py-0.5 text-xs font-bold leading-none tracking-tight ${TIER_CLASSES[tier]} ${className}`}
    >
      {tier}
    </span>
  );
}
