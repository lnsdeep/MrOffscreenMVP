interface ProvenanceBadgeProps {
  observed: boolean;
}

export function ProvenanceBadge({ observed }: ProvenanceBadgeProps) {
  return observed ? (
    <span className="inline-flex shrink-0 items-center rounded-full bg-[#0F766E] px-2 py-0.5 text-[11px] font-semibold leading-none text-[#CCFBF1]">
      Official GMS
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center rounded-full border border-[#334155] bg-[#0B0F19] px-2 py-0.5 text-[11px] font-semibold leading-none text-[#CBD5E1]">
      Kit Model Est.
    </span>
  );
}
