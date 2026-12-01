import type { LaneSlug, ManifestData } from "./types";

export const LANE_ORDER: readonly LaneSlug[] = [
  "exp",
  "mid",
  "roam",
  "jungle",
  "gold",
];

export const LANE_TO_CMS_ID: Record<LaneSlug, string> = {
  exp: "1",
  mid: "2",
  roam: "3",
  jungle: "4",
  gold: "5",
};

export const CMS_ID_TO_LANE: Record<string, LaneSlug> = {
  "1": "exp",
  "2": "mid",
  "3": "roam",
  "4": "jungle",
  "5": "gold",
};

export const LANE_SHORT_LABELS: Record<LaneSlug, string> = {
  exp: "EXP",
  mid: "Mid",
  roam: "Roam",
  jungle: "Jgl",
  gold: "Gold",
};

export const LANE_FULL_LABELS: Record<LaneSlug, string> = {
  exp: "EXP Lane",
  mid: "Mid Lane",
  roam: "Roam",
  jungle: "Jungle",
  gold: "Gold Lane",
};

export const LANE_ALIASES: Record<string, LaneSlug> = {
  "1": "exp",
  exp: "exp",
  "exp lane": "exp",
  "2": "mid",
  mid: "mid",
  "mid lane": "mid",
  "3": "roam",
  roam: "roam",
  roaming: "roam",
  "4": "jungle",
  jungle: "jungle",
  jungling: "jungle",
  "5": "gold",
  gold: "gold",
  "gold lane": "gold",
};

export function isLaneSlug(value: string): value is LaneSlug {
  return value in LANE_TO_CMS_ID;
}

export function normalizeLaneSlug(
  raw: string | null | undefined,
): LaneSlug | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const normalized = String(raw).trim().toLowerCase();
  if (!normalized || normalized === "none" || normalized === "unassigned") {
    return null;
  }
  if (normalized in LANE_ALIASES) {
    return LANE_ALIASES[normalized];
  }
  if (isLaneSlug(normalized)) {
    return normalized;
  }
  return null;
}

export function getLaneIconUrl(
  manifest: ManifestData | null | undefined,
  lane: LaneSlug,
): string | null {
  const cmsId = LANE_TO_CMS_ID[lane];
  const icon = manifest?.lanes?.[cmsId]?.icon;
  return icon && icon.trim().length > 0 ? icon : null;
}

export function getLaneLabel(lane: string, short = false): string {
  if (isLaneSlug(lane)) {
    return short ? LANE_SHORT_LABELS[lane] : LANE_FULL_LABELS[lane];
  }
  return lane;
}
