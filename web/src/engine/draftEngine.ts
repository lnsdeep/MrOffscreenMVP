import { LANE_ORDER, normalizeLaneSlug } from "../data/lanes";
import { getMatrixScore, getTierLookupMap } from "../data/loader";
import type {
  BanRecommendation,
  BootBundle,
  CompositionAnalysis,
  DraftEvaluation,
  DraftState,
  HeroRecord,
  HeroesBundle,
  LaneSlug,
  PickRecommendation,
  TierLetter,
} from "../data/types";

// Calibrated matchup weighting (strictly mirrored in src/mlbb_ds/analytics/draft_engine.py):
export const OBSERVED_EDGE_WEIGHT = 1.0;
export const PREDICTED_EDGE_WEIGHT = 0.55;
export const SAME_LANE_WEIGHT = 1.25;
export const CROSS_LANE_WEIGHT = 0.95;

export function logit(prob: number): number {
  const clipped = Math.min(Math.max(prob, 0.05), 0.95);
  return Math.log(clipped / (1.0 - clipped));
}

export function sigmoid(x: number): number {
  const clipped = Math.min(Math.max(x, -12.0), 12.0);
  return 1.0 / (1.0 + Math.exp(-clipped));
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(val * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

export function resolveTeamLanes(
  heroes: HeroesBundle,
  teamIds: readonly number[],
  teamLanes?: readonly (string | null | undefined)[] | null,
): LaneSlug[] {
  const lanesOut: LaneSlug[] = [];
  for (let idx = 0; idx < teamIds.length; idx += 1) {
    const hid = teamIds[idx];
    const rawOverride =
      teamLanes && idx < teamLanes.length ? teamLanes[idx] : null;
    const overrideSlug = normalizeLaneSlug(rawOverride);
    const resolved =
      overrideSlug ?? normalizeLaneSlug(heroes[String(hid)]?.primary_lane);
    if (resolved) {
      lanesOut.push(resolved);
    }
  }
  return lanesOut;
}

export function analyzeComposition(
  heroes: HeroesBundle,
  teamIds: readonly number[],
  teamLanes?: readonly (string | null | undefined)[] | null,
): CompositionAnalysis {
  if (teamIds.length === 0) {
    return { resolvedLanes: [], score: 0, warnings: [] };
  }

  const resolvedLanes = resolveTeamLanes(heroes, teamIds, teamLanes);
  const roleCounts = new Map<string, number>();
  let hasCc = 0;
  let hasPhysical = false;
  let hasMagic = false;

  for (let i = 0; i < teamIds.length; i += 1) {
    const hero: HeroRecord | undefined = heroes[String(teamIds[i])];
    const heroRoles = new Set(
      (hero?.roles ?? [])
        .map((r) => r.trim().toLowerCase())
        .filter((r) => r.length > 0),
    );
    for (const r of heroRoles) {
      roleCounts.set(r, (roleCounts.get(r) ?? 0) + 1);
    }

    const heroTags = new Set(
      (hero?.skill_tags ?? []).map((t) => t.trim().toLowerCase()),
    );
    if (heroTags.has("cc")) {
      hasCc += 1;
    }

    const spec = (hero?.speciality ?? []).join("|").toLowerCase();
    const isMagic =
      heroRoles.has("mage") ||
      spec.includes("magic damage") ||
      spec.includes("mixed damage");
    const isPhys =
      ((heroRoles.has("marksman") ||
        heroRoles.has("assassin") ||
        heroRoles.has("fighter")) &&
        !spec.includes("magic damage")) ||
      spec.includes("mixed damage");

    if (isMagic) {
      hasMagic = true;
    }
    if (isPhys) {
      hasPhysical = true;
    }
  }

  const laneCounts = new Map<LaneSlug, number>();
  for (const lane of resolvedLanes) {
    laneCounts.set(lane, (laneCounts.get(lane) ?? 0) + 1);
  }

  let score = 0.04 * laneCounts.size;
  const warnings: string[] = [];

  for (const [lane, cnt] of laneCounts.entries()) {
    if (cnt > 1 && lane === "gold") {
      score -= 0.14 * (cnt - 1);
      warnings.push("Double Gold Lane");
    } else if (cnt > 1 && lane === "jungle") {
      score -= 0.12 * (cnt - 1);
      warnings.push("Double Jungle");
    } else if (cnt > 1 && lane === "mid") {
      score -= 0.1 * (cnt - 1);
      warnings.push("Double Mid");
    } else if (cnt > 2) {
      score -= 0.08 * (cnt - 2);
    }
  }

  if (teamIds.length >= 3) {
    const tankSupportCount =
      (roleCounts.get("tank") ?? 0) + (roleCounts.get("support") ?? 0);
    if (tankSupportCount === 0) {
      score -= 0.08;
      warnings.push("No Tank/Support Frontline");
    }
    if (hasCc === 0) {
      score -= 0.06;
      warnings.push("No Crowd Control (CC)");
    }
  }

  if (teamIds.length >= 4) {
    if (!hasPhysical) {
      score -= 0.08;
      warnings.push("Heavy Magic (No Physical)");
    }
    if (!hasMagic) {
      score -= 0.08;
      warnings.push("Heavy Physical (No Magic)");
    }
  }

  return { resolvedLanes, score, warnings };
}

export interface PredictDraftInput {
  allyIds: readonly number[];
  enemyIds: readonly number[];
  rankTier?: string;
  daysWindow?: number;
  allyLanes?: readonly (string | null | undefined)[] | null;
  enemyLanes?: readonly (string | null | undefined)[] | null;
}

export function predictDraft(
  bundle: BootBundle,
  input: PredictDraftInput,
): DraftEvaluation {
  const rankTier = input.rankTier ?? "glory";
  const daysWindow = input.daysWindow ?? 7;
  const sliceKey = `${rankTier}:${daysWindow}`;
  const allyIds = input.allyIds.map((x) => Number(x));
  const enemyIds = input.enemyIds.map((x) => Number(x));

  const tierMap = getTierLookupMap(bundle.tierLists, sliceKey);
  const { matrices, heroes } = bundle;

  let allyMeta = 0;
  for (const h of allyIds) {
    const wr = tierMap.get(h)?.smoothed_win_rate ?? 0.5;
    allyMeta += logit(wr);
  }

  let enemyMeta = 0;
  for (const h of enemyIds) {
    const wr = tierMap.get(h)?.smoothed_win_rate ?? 0.5;
    enemyMeta += logit(wr);
  }
  const metaEdge = allyMeta - enemyMeta;

  const resolvedAllyLanes = resolveTeamLanes(heroes, allyIds, input.allyLanes);
  const resolvedEnemyLanes = resolveTeamLanes(heroes, enemyIds, input.enemyLanes);
  let counterEdge = 0;
  for (let idxA = 0; idxA < allyIds.length; idxA += 1) {
    const a = allyIds[idxA];
    const aLane = idxA < resolvedAllyLanes.length ? resolvedAllyLanes[idxA] : null;
    for (let idxE = 0; idxE < enemyIds.length; idxE += 1) {
      const e = enemyIds[idxE];
      const eLane = idxE < resolvedEnemyLanes.length ? resolvedEnemyLanes[idxE] : null;
      const laneW =
        aLane && eLane && aLane === eLane ? SAME_LANE_WEIGHT : CROSS_LANE_WEIGHT;
      const resAE = getMatrixScore(matrices, "counter", a, e, sliceKey);
      const resEA = getMatrixScore(matrices, "counter", e, a, sliceKey);
      const wAE = resAE.observed ? OBSERVED_EDGE_WEIGHT : PREDICTED_EDGE_WEIGHT;
      const wEA = resEA.observed ? OBSERVED_EDGE_WEIGHT : PREDICTED_EDGE_WEIGHT;
      counterEdge += 4.0 * laneW * 0.5 * (resAE.score * wAE - resEA.score * wEA);
    }
  }

  const teamSynergy = (team: readonly number[]): number => {
    let total = 0;
    for (let i = 0; i < team.length; i += 1) {
      for (let j = i + 1; j < team.length; j += 1) {
        const h1 = team[i];
        const h2 = team[j];
        const r12 = getMatrixScore(matrices, "synergy", h1, h2, sliceKey);
        const r21 = getMatrixScore(matrices, "synergy", h2, h1, sliceKey);
        const s12 = !r12.overridden && r21.overridden ? r21.score : r12.score;
        const s21 = !r21.overridden && r12.overridden ? r12.score : r21.score;
        total += 2.5 * 0.5 * (s12 + s21);
      }
    }
    return total;
  };

  const synergyEdge = teamSynergy(allyIds) - teamSynergy(enemyIds);
  const allyComp = analyzeComposition(heroes, allyIds, input.allyLanes);
  const enemyComp = analyzeComposition(heroes, enemyIds, input.enemyLanes);
  const compEdge = allyComp.score - enemyComp.score;

  const totalLogit = metaEdge + counterEdge + synergyEdge + compEdge;
  const allyProb = sigmoid(totalLogit);

  return {
    rankTier,
    daysWindow,
    allyIds,
    enemyIds,
    allyWinProb: roundTo(allyProb, 6),
    enemyWinProb: roundTo(1.0 - allyProb, 6),
    metaEdge: roundTo(metaEdge, 4),
    counterEdge: roundTo(counterEdge, 4),
    synergyEdge: roundTo(synergyEdge, 4),
    compEdge: roundTo(compEdge, 4),
    allyWarnings: allyComp.warnings,
    enemyWarnings: enemyComp.warnings,
  };
}

export interface RecommendPicksInput {
  allyIds?: readonly number[];
  enemyIds?: readonly number[];
  bannedIds?: readonly number[];
  lane?: string | null;
  role?: string | null;
  rankTier?: string;
  daysWindow?: number;
  topN?: number;
  allyLanes?: readonly (string | null | undefined)[] | null;
  enemyLanes?: readonly (string | null | undefined)[] | null;
}

export function recommendPicks(
  bundle: BootBundle,
  input: RecommendPicksInput = {},
): PickRecommendation[] {
  const rankTier = input.rankTier ?? "glory";
  const daysWindow = input.daysWindow ?? 7;
  const sliceKey = `${rankTier}:${daysWindow}`;
  const topN = input.topN ?? 10;

  const allyIds = (input.allyIds ?? []).map((x) => Number(x));
  const enemyIds = (input.enemyIds ?? []).map((x) => Number(x));
  const bannedIds = (input.bannedIds ?? []).map((x) => Number(x));
  const unavailable = new Set<number>([...allyIds, ...enemyIds, ...bannedIds]);

  const normLane =
    input.lane && input.lane !== "all" ? normalizeLaneSlug(input.lane) : null;
  const normRole = input.role ? input.role.trim().toLowerCase() : null;

  const tierMap = getTierLookupMap(bundle.tierLists, sliceKey);
  const baseEval = predictDraft(bundle, {
    allyIds,
    enemyIds,
    rankTier,
    daysWindow,
    allyLanes: input.allyLanes,
    enemyLanes: input.enemyLanes,
  });

  const sortedHeroes = Object.values(bundle.heroes).sort((a, b) => a.id - b.id);
  const results: PickRecommendation[] = [];

  for (const hero of sortedHeroes) {
    const hid = hero.id;
    if (unavailable.has(hid)) {
      continue;
    }

    const heroLanes = hero.lanes.map((l) => l.trim().toLowerCase());
    const heroRoles = hero.roles.map((r) => r.trim().toLowerCase());
    if (normLane && !heroLanes.includes(normLane)) {
      continue;
    }
    if (normRole && normRole !== "all" && !heroRoles.includes(normRole)) {
      continue;
    }

    const candidateAllyLanes =
      input.allyLanes !== undefined &&
      input.allyLanes !== null &&
      normLane !== null &&
      input.allyLanes.length === allyIds.length
        ? [...input.allyLanes, normLane]
        : input.allyLanes;

    const after = predictDraft(bundle, {
      allyIds: [...allyIds, hid],
      enemyIds,
      rankTier,
      daysWindow,
      allyLanes: candidateAllyLanes,
      enemyLanes: input.enemyLanes,
    });

    let avgCounter = 0;
    let anyCounterObserved = false;
    if (enemyIds.length > 0) {
      let sum = 0;
      for (const e of enemyIds) {
        const rHE = getMatrixScore(
          bundle.matrices,
          "counter",
          hid,
          e,
          sliceKey,
        );
        const rEH = getMatrixScore(
          bundle.matrices,
          "counter",
          e,
          hid,
          sliceKey,
        );
        sum += 0.5 * (rHE.score - rEH.score);
        if (rHE.observed || rEH.observed) {
          anyCounterObserved = true;
        }
      }
      avgCounter = sum / enemyIds.length;
    }

    let avgSynergy = 0;
    let anySynergyObserved = false;
    if (allyIds.length > 0) {
      let sum = 0;
      for (const a of allyIds) {
        const rHA = getMatrixScore(
          bundle.matrices,
          "synergy",
          hid,
          a,
          sliceKey,
        );
        const rAH = getMatrixScore(
          bundle.matrices,
          "synergy",
          a,
          hid,
          sliceKey,
        );
        const score = !rHA.overridden && rAH.overridden ? rAH.score : rHA.score;
        sum += score;
        if (rHA.observed || rAH.observed) {
          anySynergyObserved = true;
        }
      }
      avgSynergy = sum / allyIds.length;
    }

    const observed =
      enemyIds.length > 0
        ? anyCounterObserved
        : allyIds.length > 0
          ? anySynergyObserved
          : true;

    const tInfo = tierMap.get(hid);
    results.push({
      heroId: hid,
      heroName: hero.name,
      roles: hero.roles,
      lanes: hero.lanes,
      primaryLane: hero.primary_lane,
      tier: (tInfo?.tier ?? "B") as TierLetter,
      metaScore: tInfo?.meta_score ?? 50.0,
      smoothedWinRate: tInfo?.smoothed_win_rate ?? 0.5,
      avgCounterVsEnemies: roundTo(avgCounter, 5),
      avgSynergyWithAllies: roundTo(avgSynergy, 5),
      draftWinProb: roundTo(after.allyWinProb, 5),
      winProbDelta: roundTo(after.allyWinProb - baseEval.allyWinProb, 5),
      observed,
    });
  }

  results.sort((a, b) => {
    if (b.draftWinProb !== a.draftWinProb) {
      return b.draftWinProb - a.draftWinProb;
    }
    if (b.avgCounterVsEnemies !== a.avgCounterVsEnemies) {
      return b.avgCounterVsEnemies - a.avgCounterVsEnemies;
    }
    if (b.metaScore !== a.metaScore) {
      return b.metaScore - a.metaScore;
    }
    return a.heroId - b.heroId;
  });

  return results.slice(0, topN);
}

export interface RecommendBansInput {
  allyIds?: readonly number[];
  enemyIds?: readonly number[];
  bannedIds?: readonly number[];
  enemySlotIds?: readonly (number | null)[];
  lane?: string | null;
  rankTier?: string;
  daysWindow?: number;
  topN?: number;
}

export function recommendBans(
  bundle: BootBundle,
  input: RecommendBansInput = {},
): BanRecommendation[] {
  const rankTier = input.rankTier ?? "glory";
  const daysWindow = input.daysWindow ?? 7;
  const sliceKey = `${rankTier}:${daysWindow}`;
  const topN = input.topN ?? 10;

  const allyIds = (input.allyIds ?? []).map((x) => Number(x));
  const enemyIds = (input.enemyIds ?? []).map((x) => Number(x));
  const bannedIds = (input.bannedIds ?? []).map((x) => Number(x));
  const unavailable = new Set<number>([...allyIds, ...enemyIds, ...bannedIds]);

  const normLane =
    input.lane && input.lane !== "all" ? normalizeLaneSlug(input.lane) : null;

  let openEnemyLanes: LaneSlug[];
  if (input.enemySlotIds && input.enemySlotIds.length === LANE_ORDER.length) {
    openEnemyLanes = LANE_ORDER.filter(
      (_, idx) => input.enemySlotIds?.[idx] === null,
    );
  } else {
    const takenEnemyLanes = new Set(
      resolveTeamLanes(bundle.heroes, enemyIds, null),
    );
    openEnemyLanes = LANE_ORDER.filter((l) => !takenEnemyLanes.has(l));
  }
  const openEnemyLaneSet = new Set<string>(openEnemyLanes);

  const tierMap = getTierLookupMap(bundle.tierLists, sliceKey);
  const sortedHeroes = Object.values(bundle.heroes).sort((a, b) => a.id - b.id);
  const results: BanRecommendation[] = [];

  for (const hero of sortedHeroes) {
    const hid = hero.id;
    if (unavailable.has(hid)) {
      continue;
    }

    const heroLanes = hero.lanes.map((l) => l.trim().toLowerCase());
    if (normLane && !heroLanes.includes(normLane)) {
      continue;
    }

    const tInfo = tierMap.get(hid);
    const contestRate = tInfo?.contest_rate ?? 0;
    const banRate = tInfo?.ban_rate ?? 0;
    const matchPresence = tInfo?.match_presence ?? 0;
    const metaScore = tInfo?.meta_score ?? 50.0;

    const contestNorm = clamp(contestRate, 0, 1);
    const metaNorm = clamp(metaScore / 100, 0, 1);

    let avgCounterVsAllies = 0;
    let anyCounterObserved = false;
    if (allyIds.length > 0) {
      let sum = 0;
      for (const a of allyIds) {
        const rHA = getMatrixScore(
          bundle.matrices,
          "counter",
          hid,
          a,
          sliceKey,
        );
        const rAH = getMatrixScore(
          bundle.matrices,
          "counter",
          a,
          hid,
          sliceKey,
        );
        const net = 0.5 * (rHA.score - rAH.score);
        sum += Math.max(0, net);
        if (rHA.observed || rAH.observed) {
          anyCounterObserved = true;
        }
      }
      avgCounterVsAllies = sum / allyIds.length;
    }
    const counterNorm = clamp(avgCounterVsAllies / 0.08, 0, 1);

    const primaryNorm = normalizeLaneSlug(hero.primary_lane);
    const matchesPrimary =
      primaryNorm !== null && openEnemyLaneSet.has(primaryNorm);
    const matchesAnyOpen = heroLanes.some((l) => openEnemyLaneSet.has(l));

    let laneRelevance = 0;
    if (openEnemyLanes.length > 0) {
      if (matchesPrimary) {
        laneRelevance = 1.0;
      } else if (matchesAnyOpen) {
        laneRelevance = 0.75;
      }
    }

    const banScore =
      Math.round(
        (0.4 * contestNorm +
          0.3 * metaNorm +
          0.2 * counterNorm +
          0.1 * laneRelevance) *
          1000,
      ) / 10;

    const observed = allyIds.length === 0 ? true : anyCounterObserved;

    results.push({
      heroId: hid,
      heroName: hero.name,
      roles: hero.roles,
      lanes: hero.lanes,
      primaryLane: hero.primary_lane,
      tier: (tInfo?.tier ?? "B") as TierLetter,
      metaScore,
      contestRate,
      banRate,
      matchPresence,
      avgCounterVsAllies: roundTo(avgCounterVsAllies, 5),
      matchesOpenEnemyLane: matchesAnyOpen,
      banScore,
      observed,
    });
  }

  results.sort((a, b) => {
    if (b.banScore !== a.banScore) {
      return b.banScore - a.banScore;
    }
    if (b.contestRate !== a.contestRate) {
      return b.contestRate - a.contestRate;
    }
    if (b.metaScore !== a.metaScore) {
      return b.metaScore - a.metaScore;
    }
    return a.heroId - b.heroId;
  });

  return results.slice(0, topN);
}

export function extractCompactTeams(draft: DraftState): {
  allyIds: number[];
  allyLanes: (LaneSlug | null)[];
  enemyIds: number[];
  enemyLanes: (LaneSlug | null)[];
  activeBans: number[];
} {
  const allyIds: number[] = [];
  const allyLanes: (LaneSlug | null)[] = [];
  const enemyIds: number[] = [];
  const enemyLanes: (LaneSlug | null)[] = [];

  for (let i = 0; i < 5; i += 1) {
    const aId = draft.allyIds[i];
    if (aId !== null) {
      allyIds.push(aId);
      allyLanes.push(draft.allyLanes[i] ?? null);
    }
    const eId = draft.enemyIds[i];
    if (eId !== null) {
      enemyIds.push(eId);
      enemyLanes.push(draft.enemyLanes[i] ?? null);
    }
  }

  return {
    allyIds,
    allyLanes,
    enemyIds,
    enemyLanes,
    activeBans: draft.bans.slice(0, draft.banLimit),
  };
}
