import { useEffect, useMemo, useState } from "react";
import { getHeroImageChain } from "../data/loader";
import type { HeroImageKind, HeroRecord } from "../data/types";

interface HeroAvatarProps {
  hero: HeroRecord | null | undefined;
  preferredKind?: HeroImageKind;
  sizeClass?: string;
  className?: string;
  lazy?: boolean;
}

export function HeroAvatar({
  hero,
  preferredKind = "squarehead",
  sizeClass = "h-10 w-10",
  className = "",
  lazy = true,
}: HeroAvatarProps) {
  const chain = useMemo(
    () => getHeroImageChain(hero, preferredKind),
    [hero, preferredKind],
  );
  const chainKey = chain.join("|");
  const [attemptIdx, setAttemptIdx] = useState(0);

  useEffect(() => {
    setAttemptIdx(0);
  }, [hero?.id, preferredKind, chainKey]);

  const currentSrc = attemptIdx < chain.length ? chain[attemptIdx] : null;
  const monogram = (hero?.name ?? "??").trim().slice(0, 2).toUpperCase() || "??";

  return (
    <div
      className={`relative aspect-square shrink-0 overflow-hidden rounded-lg border border-[#2A3650] bg-[#1B2438] ${sizeClass} ${className}`}
    >
      {currentSrc ? (
        <img
          src={currentSrc}
          alt={hero?.name ?? "Hero portrait"}
          loading={lazy ? "lazy" : undefined}
          decoding="async"
          className="h-full w-full object-cover"
          onError={() => setAttemptIdx((prev) => prev + 1)}
        />
      ) : (
        <svg
          viewBox="0 0 40 40"
          role="img"
          aria-label={hero?.name ? `${hero.name} monogram` : "Hero monogram"}
          data-avatar-fallback="monogram"
          className="h-full w-full"
        >
          <rect width="40" height="40" rx="8" fill="#131A2A" />
          <circle
            cx="20"
            cy="20"
            r="15"
            fill="#1B2438"
            stroke="#38BDF8"
            strokeWidth="1.5"
            strokeOpacity="0.65"
          />
          <text
            x="20"
            y="24.5"
            textAnchor="middle"
            fill="#F8FAFC"
            fontSize="12"
            fontWeight="700"
            fontFamily="Inter, system-ui, sans-serif"
          >
            {monogram}
          </text>
        </svg>
      )}
    </div>
  );
}
