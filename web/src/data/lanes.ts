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

export function isLaneSlug(value: string): value is LaneSlug {
  return value in LANE_TO_CMS_ID;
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
