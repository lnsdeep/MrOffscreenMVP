import type {
  BanLimit,
  ContextState,
  DraftState,
  HeroesBundle,
  LaneSlug,
  ManifestData,
} from "../data/types";

const CONTEXT_STORAGE_KEY = "mlbb_draftlab_context_v1";
const DRAFT_STORAGE_KEY = "mlbb_draftlab_draft_v1";

export const DEFAULT_CONTEXT: ContextState = {
  rank: "glory",
  days: 7,
};

export const DEFAULT_SLOT_LANES: readonly LaneSlug[] = [
  "exp",
  "mid",
  "roam",
  "jungle",
  "gold",
];

export function createEmptyDraft(banLimit: BanLimit = 10): DraftState {
  return {
    allyIds: [null, null, null, null, null],
    enemyIds: [null, null, null, null, null],
    allyLanes: [null, null, null, null, null],
    enemyLanes: [null, null, null, null, null],
    bans: [],
    banLimit,
  };
}

export function sanitizeContextState(
  ctx: Partial<ContextState> | null | undefined,
  manifest?: ManifestData,
): ContextState {
  let rank =
    typeof ctx?.rank === "string" && ctx.rank.trim().length > 0
      ? ctx.rank.trim()
      : DEFAULT_CONTEXT.rank;

  let days =
    typeof ctx?.days === "number" &&
    Number.isInteger(ctx.days) &&
    ctx.days > 0
      ? ctx.days
      : DEFAULT_CONTEXT.days;

  if (manifest) {
    const rankKeys = Object.keys(manifest.ranks ?? {});
    if (
      rankKeys.length > 0 &&
      !Object.prototype.hasOwnProperty.call(manifest.ranks, rank)
    ) {
      rank = Object.prototype.hasOwnProperty.call(
        manifest.ranks,
        DEFAULT_CONTEXT.rank,
      )
        ? DEFAULT_CONTEXT.rank
        : rankKeys[0];
    }

    const timeframeKeys = Object.keys(manifest.timeframes ?? {}).sort(
      (a, b) => Number(a) - Number(b),
    );
    if (
      timeframeKeys.length > 0 &&
      !Object.prototype.hasOwnProperty.call(manifest.timeframes, String(days))
    ) {
      if (
        Object.prototype.hasOwnProperty.call(
          manifest.timeframes,
          String(DEFAULT_CONTEXT.days),
        )
      ) {
        days = DEFAULT_CONTEXT.days;
      } else {
        const firstDay = Number(timeframeKeys[0]);
        days =
          Number.isInteger(firstDay) && firstDay > 0
            ? firstDay
            : DEFAULT_CONTEXT.days;
      }
    }
  }

  return { rank, days };
}

export function loadContextState(manifest?: ManifestData): ContextState {
  try {
    const raw = window.localStorage.getItem(CONTEXT_STORAGE_KEY);
    if (!raw) {
      return sanitizeContextState(DEFAULT_CONTEXT, manifest);
    }
    const parsed = JSON.parse(raw) as Partial<ContextState>;
    return sanitizeContextState(parsed, manifest);
  } catch {
    return sanitizeContextState(DEFAULT_CONTEXT, manifest);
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
      out[i] = isValidHeroId(item) ? (item as T) : fallback;
    }
  }
  return out;
}

export function isDraftEmpty(draft: DraftState): boolean {
  return (
    draft.allyIds.every((id) => id === null) &&
    draft.enemyIds.every((id) => id === null) &&
    draft.bans.length === 0
  );
}

export function sanitizeDraftState(
  draft: Partial<DraftState> | null | undefined,
  heroes?: HeroesBundle,
): DraftState {
  if (!draft || typeof draft !== "object") {
    return createEmptyDraft();
  }

  const banLimit: BanLimit =
    draft.banLimit === 6 || draft.banLimit === 8 || draft.banLimit === 10
      ? draft.banLimit
      : 10;

  const allyIds = normalizeSlotArray<number | null>(
    draft.allyIds,
    5,
    null,
    isValidHeroId,
  );
  const enemyIds = normalizeSlotArray<number | null>(
    draft.enemyIds,
    5,
    null,
    isValidHeroId,
  );
  const allyLanes = normalizeSlotArray<LaneSlug | null>(
    draft.allyLanes,
    5,
    null,
    isValidLaneSlug,
  );
  const enemyLanes = normalizeSlotArray<LaneSlug | null>(
    draft.enemyLanes,
    5,
    null,
    isValidLaneSlug,
  );

  const isKnownHero = (id: number): boolean =>
    !heroes || Object.prototype.hasOwnProperty.call(heroes, String(id));

  const seen = new Set<number>();
  for (let i = 0; i < 5; i += 1) {
    const id = allyIds[i];
    if (id !== null) {
      if (!isKnownHero(id)) {
        allyIds[i] = null;
        allyLanes[i] = null;
      } else if (seen.has(id)) {
        allyIds[i] = null;
      } else {
        seen.add(id);
      }
    }
  }
  for (let i = 0; i < 5; i += 1) {
    const id = enemyIds[i];
    if (id !== null) {
      if (!isKnownHero(id)) {
        enemyIds[i] = null;
        enemyLanes[i] = null;
      } else if (seen.has(id)) {
        enemyIds[i] = null;
      } else {
        seen.add(id);
      }
    }
  }

  const bans: number[] = [];
  if (Array.isArray(draft.bans)) {
    for (const id of draft.bans) {
      if (!isValidHeroId(id) || !isKnownHero(id) || seen.has(id)) {
        continue;
      }
      seen.add(id);
      bans.push(id);
      if (bans.length >= banLimit) {
        break;
      }
    }
  }

  return {
    allyIds,
    enemyIds,
    allyLanes,
    enemyLanes,
    bans,
    banLimit,
  };
}

export function loadDraftState(heroes?: HeroesBundle): DraftState {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) {
      return createEmptyDraft();
    }
    const parsed = JSON.parse(raw) as Partial<DraftState>;
    return sanitizeDraftState(parsed, heroes);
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

export function getDefaultBanLimitForRank(rank: string): BanLimit {
  const norm = rank.trim().toLowerCase();
  if (norm === "epic") return 6;
  if (norm === "legend") return 8;
  return 10;
}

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

export function setDraftPickSlot(
  draft: DraftState,
  side: "ally" | "enemy",
  slotIdx: number,
  heroId: number | null,
  lane?: LaneSlug | null,
): DraftState {
  if (slotIdx < 0 || slotIdx >= 5) {
    return draft;
  }

  const ids = side === "ally" ? [...draft.allyIds] : [...draft.enemyIds];
  const lanes = side === "ally" ? [...draft.allyLanes] : [...draft.enemyLanes];

  if (heroId === null) {
    ids[slotIdx] = null;
    lanes[slotIdx] = lane !== undefined ? lane : null;
  } else {
    if (!isValidHeroId(heroId)) {
      return draft;
    }
    const existingAtSlot = ids[slotIdx] === heroId;
    if (!existingAtSlot && isHeroInDraft(draft, heroId)) {
      return draft;
    }
    ids[slotIdx] = heroId;
    lanes[slotIdx] =
      lane !== undefined
        ? lane
        : (lanes[slotIdx] ?? DEFAULT_SLOT_LANES[slotIdx]);
  }

  const next: DraftState =
    side === "ally"
      ? { ...draft, allyIds: ids, allyLanes: lanes }
      : { ...draft, enemyIds: ids, enemyLanes: lanes };
  saveDraftState(next);
  return next;
}

export function setDraftSlotLane(
  draft: DraftState,
  side: "ally" | "enemy",
  slotIdx: number,
  lane: LaneSlug | null,
): DraftState {
  if (slotIdx < 0 || slotIdx >= 5) {
    return draft;
  }
  const lanes = side === "ally" ? [...draft.allyLanes] : [...draft.enemyLanes];
  lanes[slotIdx] = lane;
  const next: DraftState =
    side === "ally"
      ? { ...draft, allyLanes: lanes }
      : { ...draft, enemyLanes: lanes };
  saveDraftState(next);
  return next;
}

export function setDraftBanSlot(
  draft: DraftState,
  banIdx: number,
  heroId: number | null,
): DraftState {
  if (banIdx < 0 || banIdx >= draft.banLimit) {
    return draft;
  }
  const activeBans = draft.bans.slice(0, draft.banLimit);

  if (heroId === null) {
    if (banIdx >= activeBans.length) {
      return draft;
    }
    activeBans.splice(banIdx, 1);
  } else {
    if (!isValidHeroId(heroId)) {
      return draft;
    }
    const existingHere =
      banIdx < activeBans.length && activeBans[banIdx] === heroId;
    if (!existingHere && isHeroInDraft(draft, heroId)) {
      return draft;
    }
    if (banIdx < activeBans.length) {
      activeBans[banIdx] = heroId;
    } else if (activeBans.length < draft.banLimit) {
      activeBans.push(heroId);
    } else {
      return draft;
    }
  }

  const next: DraftState = {
    ...draft,
    bans: activeBans,
  };
  saveDraftState(next);
  return next;
}

export function swapDraftSides(draft: DraftState): DraftState {
  const next: DraftState = {
    ...draft,
    allyIds: [...draft.enemyIds],
    enemyIds: [...draft.allyIds],
    allyLanes: [...draft.enemyLanes],
    enemyLanes: [...draft.allyLanes],
  };
  saveDraftState(next);
  return next;
}

export function setDraftBanLimit(
  draft: DraftState,
  banLimit: BanLimit,
): DraftState {
  const next: DraftState = {
    ...draft,
    banLimit,
    bans: draft.bans.slice(0, banLimit),
  };
  saveDraftState(next);
  return next;
}
