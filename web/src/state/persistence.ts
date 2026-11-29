import type { ContextState, DraftState, LaneSlug } from "../data/types";

const CONTEXT_STORAGE_KEY = "mlbb_draftlab_context_v1";
const DRAFT_STORAGE_KEY = "mlbb_draftlab_draft_v1";

export const DEFAULT_CONTEXT: ContextState = {
  rank: "glory",
  days: 7,
};

export function createEmptyDraft(banLimit: 6 | 10 = 10): DraftState {
  return {
    allyIds: [null, null, null, null, null],
    enemyIds: [null, null, null, null, null],
    allyLanes: [null, null, null, null, null],
    enemyLanes: [null, null, null, null, null],
    bans: [],
    banLimit,
  };
}

export function loadContextState(): ContextState {
  try {
    const raw = window.localStorage.getItem(CONTEXT_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_CONTEXT };
    }
    const parsed = JSON.parse(raw) as Partial<ContextState>;
    const rank =
      typeof parsed.rank === "string" && parsed.rank.length > 0
        ? parsed.rank
        : DEFAULT_CONTEXT.rank;
    const days =
      typeof parsed.days === "number" && Number.isFinite(parsed.days)
        ? parsed.days
        : DEFAULT_CONTEXT.days;
    return { rank, days };
  } catch {
    return { ...DEFAULT_CONTEXT };
  }
}

export function saveContextState(ctx: ContextState): void {
  try {
    window.localStorage.setItem(CONTEXT_STORAGE_KEY, JSON.stringify(ctx));
  } catch {
    // Ignore storage errors (private mode / quota exceeded)
  }
}

const VALID_LANE_SLUGS = new Set<LaneSlug>([
  "exp",
  "mid",
  "roam",
  "jungle",
  "gold",
]);

function isValidHeroId(item: unknown): item is number {
  return typeof item === "number" && Number.isInteger(item) && item > 0;
}

function isValidLaneSlug(item: unknown): item is LaneSlug {
  return typeof item === "string" && VALID_LANE_SLUGS.has(item as LaneSlug);
}

export function normalizeSlotArray<T>(
  arr: unknown,
  length: number,
  fallback: T,
  validate?: (item: unknown) => boolean,
): T[] {
  if (!Array.isArray(arr)) {
    return new Array<T>(length).fill(fallback);
  }
  const out = new Array<T>(length);
  for (let i = 0; i < length; i += 1) {
    const item = arr[i];
    if (validate) {
      out[i] = validate(item) ? (item as T) : fallback;
    } else {
      out[i] = (isValidHeroId(item) ? item : null) as T;
    }
  }
  return out;
}

export function loadDraftState(): DraftState {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) {
      return createEmptyDraft();
    }
    const parsed = JSON.parse(raw) as Partial<DraftState>;
    const banLimit: 6 | 10 = parsed.banLimit === 6 ? 6 : 10;
    const bans = Array.isArray(parsed.bans)
      ? parsed.bans.filter((id): id is number => isValidHeroId(id))
      : [];
    return {
      allyIds: normalizeSlotArray<number | null>(
        parsed.allyIds,
        5,
        null,
        isValidHeroId,
      ),
      enemyIds: normalizeSlotArray<number | null>(
        parsed.enemyIds,
        5,
        null,
        isValidHeroId,
      ),
      allyLanes: normalizeSlotArray<LaneSlug | null>(
        parsed.allyLanes,
        5,
        null,
        isValidLaneSlug,
      ),
      enemyLanes: normalizeSlotArray<LaneSlug | null>(
        parsed.enemyLanes,
        5,
        null,
        isValidLaneSlug,
      ),
      bans,
      banLimit,
    };
  } catch {
    return createEmptyDraft();
  }
}

export function saveDraftState(draft: DraftState): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage errors
  }
}

export type DraftInsertTarget = "ally" | "enemy" | "ban";

export interface DraftInsertResult {
  draft: DraftState;
  status: "added" | "duplicate" | "full";
  message: string;
}

const DEFAULT_SLOT_LANES: readonly LaneSlug[] = [
  "exp",
  "mid",
  "roam",
  "jungle",
  "gold",
];

export function isHeroInDraft(draft: DraftState, heroId: number): boolean {
  const activeBans = draft.bans.slice(0, draft.banLimit);
  return (
    draft.allyIds.includes(heroId) ||
    draft.enemyIds.includes(heroId) ||
    activeBans.includes(heroId)
  );
}

export function addHeroToDraft(
  draft: DraftState,
  heroId: number,
  target: DraftInsertTarget,
  preferredLane?: string,
): DraftInsertResult {
  if (isHeroInDraft(draft, heroId)) {
    return {
      draft,
      status: "duplicate",
      message: "Already in draft",
    };
  }

  if (target === "ban") {
    const activeBans = draft.bans.slice(0, draft.banLimit);
    if (activeBans.length >= draft.banLimit) {
      return {
        draft,
        status: "full",
        message: `Ban tray full (${draft.banLimit})`,
      };
    }
    const next: DraftState = {
      ...draft,
      bans: [...activeBans, heroId],
    };
    saveDraftState(next);
    return {
      draft: next,
      status: "added",
      message: "Added to Bans",
    };
  }

  const ids = target === "ally" ? [...draft.allyIds] : [...draft.enemyIds];
  const lanes =
    target === "ally" ? [...draft.allyLanes] : [...draft.enemyLanes];

  let chosenIdx = -1;
  if (preferredLane) {
    const laneIdx = DEFAULT_SLOT_LANES.indexOf(preferredLane as LaneSlug);
    if (laneIdx !== -1 && ids[laneIdx] === null) {
      chosenIdx = laneIdx;
    }
  }
  if (chosenIdx === -1) {
    chosenIdx = ids.findIndex((x) => x === null);
  }
  if (chosenIdx === -1) {
    return {
      draft,
      status: "full",
      message: `${target === "ally" ? "Blue" : "Red"} team full (5/5)`,
    };
  }

  ids[chosenIdx] = heroId;
  lanes[chosenIdx] = DEFAULT_SLOT_LANES[chosenIdx];

  const next: DraftState =
    target === "ally"
      ? { ...draft, allyIds: ids, allyLanes: lanes }
      : { ...draft, enemyIds: ids, enemyLanes: lanes };
  saveDraftState(next);
  return {
    draft: next,
    status: "added",
    message: target === "ally" ? "Added to Blue" : "Added to Red",
  };
}
