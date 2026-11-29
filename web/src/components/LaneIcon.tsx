import { useEffect, useState } from "react";
import { getLaneIconUrl } from "../data/lanes";
import type { LaneSlug, ManifestData } from "../data/types";

interface LaneIconProps {
  lane: LaneSlug | "all";
  manifest?: ManifestData | null;
  size?: number;
  className?: string;
}

function FallbackLaneSvg({
  lane,
  size,
  className,
}: {
  lane: LaneSlug | "all";
  size: number;
  className: string;
}) {
  const shared = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    "data-lane-fallback": lane,
    className: `shrink-0 ${className}`,
  };

  switch (lane) {
    case "exp":
      return (
        <svg {...shared}>
          <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
          <path d="M13 19l6-6" />
          <path d="M16 16l4 4" />
          <path d="M19 21l2-2" />
        </svg>
      );
    case "mid":
      return (
        <svg {...shared}>
          <polygon points="12 2 15.5 8.5 22 12 15.5 15.5 12 22 8.5 15.5 2 12 8.5 8.5 12 2" />
        </svg>
      );
    case "roam":
      return (
        <svg {...shared}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="M12 8v8" />
          <path d="M8 12h8" />
        </svg>
      );
    case "jungle":
      return (
        <svg {...shared}>
          <path d="M5 19c1-5 4-9 8-13" />
          <path d="M10 20c2-5 5-9 9-12" />
          <path d="M16 19c1-3 2-5 4-7" />
        </svg>
      );
    case "gold":
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v10" />
          <path d="M14.5 9.5a2.5 2.5 0 0 0-5 0c0 2 5 2 5 4.5a2.5 2.5 0 0 1-5 0" />
        </svg>
      );
    case "all":
    default:
      return (
        <svg {...shared}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      );
  }
}

export function LaneIcon({
  lane,
  manifest,
  size = 16,
  className = "",
}: LaneIconProps) {
  const iconUrl = lane === "all" ? null : getLaneIconUrl(manifest, lane);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [iconUrl]);

  if (iconUrl && !imgError) {
    return (
      <img
        src={iconUrl}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={`shrink-0 object-contain ${className}`}
        onError={() => setImgError(true)}
      />
    );
  }

  return <FallbackLaneSvg lane={lane} size={size} className={className} />;
}
