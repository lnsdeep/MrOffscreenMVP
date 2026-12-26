import { normalizeLaneSlug } from "../data/lanes";
import { getMatrixScore } from "../data/loader";
import type {
  BootBundle,
  HeroBuildsBundle,
  HeroDetailsBundle,
  HeroRecord,
  LaneSlug,
  ReferenceCatalogBundle,
} from "../data/types";
import {
  type BuildSwapSuggestion,
  type CounterItemRecommendation,
  recommendCounterItems,
  suggestBuildSwapsForAlly,
} from "./counterItems";

export type MatchupLabel = "strong" | "edge" | "even" | "watch" | "threat";

export interface FightPlanTarget {
  enemyId: number;
  enemy: HeroRecord;
  enemyLane: LaneSlug | null;
  netEdge: number;
  observed: boolean;
  label: MatchupLabel;
  sameLane: boolean;
  fitTags: string[];
}

export interface AllyFightPlan {
  allyId: number;
  ally: HeroRecord;
  slotIdx: number;
  assignedLane: LaneSlug;
  focusTargets: FightPlanTarget[];
  avoidTargets: FightPlanTarget[];
  buildSwaps: BuildSwapSuggestion[];
}

export interface TeamCounterChecklistItem extends CounterItemRecommendation {
  suggestedBuyers: HeroRecord[];
}

export interface FightPlanSummary {
  allyCount: number;
  enemyCount: number;
  isComplete5v5: boolean;
  allyPlans: AllyFightPlan[];
  checklist: TeamCounterChecklistItem[];
}

export const STRONG_EDGE_THRESHOLD = 0.015;
export const EDGE_THRESHOLD = 0.003;
export const WATCH_THRESHOLD = -0.003;
export const THREAT_THRESHOLD = -0.015;

export function classifyMatchupLabel(netEdge: number): MatchupLabel {
  if (netEdge >= STRONG_EDGE_THRESHOLD) return "strong";
  if (netEdge >= EDGE_THRESHOLD) return "edge";
  if (netEdge <= THREAT_THRESHOLD) return "threat";
  if (netEdge <= WATCH_THRESHOLD) return "watch";
  return "even";
}

export function getMatchupLabelText(label: MatchupLabel): string {
  switch (label) {
    case "strong":
      return "Strong";
    case "edge":
      return "Edge";
    case "watch":
      return "Watch Out";
    case "threat":
      return "Hard Threat";
    default:
      return "Even";
  }
}

function getHeroSkillText(heroId: number, details?: HeroDetailsBundle | null): string {
  const detail = details?.[String(heroId)];
  if (!detail?.skills?.length) return "";
  return detail.skills.map((s) => `${s.name} ${s.desc}`).join(" ").toLowerCase();
}

function hasMaxHpShredKit(hero: HeroRecord, skillText: string): boolean {
  if (
    skillText &&
    /of\s+(?:the\s+)?target(?:'s|s)?\s+(?:max|current)\s+hp|target(?:'s|s)?\s+(?:max|current)\s+hp\s+as\s+(?:magic|physical|true)\s+damage/.test(
      skillText,
    )
  ) {
    return true;
  }
  const spec = hero.speciality.join(" ").toLowerCase();
  return spec.includes("damage") && hero.roles.includes("Mage") && (hero.ability[2] ?? 0) >= 60;
}

function isHighHpFrontline(hero: HeroRecord): boolean {
  return hero.roles.includes("Tank") || (hero.ability[0] ?? 0) >= 70;
}

function isSustainOrSupport(hero: HeroRecord): boolean {
  if (hero.roles.includes("Support")) return true;
  return hero.speciality.some((sp) => /regen|heal/i.test(sp));
}

function isBacklineSquishy(hero: HeroRecord): boolean {
  const dur = hero.ability[0] ?? 50;
  return (hero.roles.includes("Marksman") || hero.roles.includes("Mage")) && dur <= 45;
}

function hasDisengageOrCleanse(hero: HeroRecord, skillText: string): boolean {
  if (skillText && /purify|remove all debuff|immune to control|crowd control immunity|movement speed/.test(skillText)) {
    return hero.roles.includes("Support") || /purify|remove all debuff|immune to control|crowd control immunity/.test(skillText);
  }
  return hero.roles.includes("Support");
}

function isBurstOrDiveThreat(hero: HeroRecord): boolean {
  return hero.roles.includes("Assassin") || hero.speciality.some((sp) => /burst|chase|initiator/i.test(sp));
}

function isSuppressOrHeavyCc(hero: HeroRecord, skillText: string): boolean {
  if (skillText && /suppress/.test(skillText)) return true;
  return (hero.ability[2] ?? 0) >= 85;
}

function buildFitTags(
  ally: HeroRecord,
  enemy: HeroRecord,
  label: MatchupLabel,
  sameLane: boolean,
  allySkillText: string,
  enemySkillText: string,
): string[] {
  const tags: string[] = [];

  if (label === "strong" || label === "edge" || label === "even") {
    const enemyTanky = isHighHpFrontline(enemy);
    const allyShred = hasMaxHpShredKit(ally, allySkillText);
    if (allyShred && enemyTanky) {
      tags.push("Max-HP shred vs high HP");
    } else if (enemyTanky && ally.roles.includes("Mage") && (ally.ability[2] ?? 0) >= 50) {
      tags.push("Kites high-HP frontline");
    } else if (enemyTanky && (ally.roles.includes("Marksman") || ally.roles.includes("Fighter"))) {
      tags.push("Frontline pressure");
    }

    if (isBacklineSquishy(enemy) && (ally.roles.includes("Assassin") || ally.roles.includes("Fighter") || ally.roles.includes("Tank"))) {
      tags.push("Backline target");
    }

    if (isSustainOrSupport(enemy)) {
      tags.push("Priority anti-heal target");
    }

    if (tags.length === 0 && sameLane) {
      tags.push("Favorable lane matchup");
    }
  } else {
    if (hasDisengageOrCleanse(enemy, enemySkillText)) {
      tags.push("Disengage / CC answer");
    }
    if (isSuppressOrHeavyCc(enemy, enemySkillText)) {
      tags.push("Heavy CC / lock threat");
    } else if (isBurstOrDiveThreat(enemy) && (ally.ability[0] ?? 50) <= 50) {
      if (enemy.roles.includes("Mage") || enemy.roles.includes("Marksman")) {
        tags.push("Long-range / burst threat");
      } else {
        tags.push("Dive / burst threat");
      }
    }
    if (tags.length === 0 && sameLane) {
      tags.push("Tough lane matchup");
    }
  }

  return tags.slice(0, 2);
}

function getPreferredBuyerLaneOrRole(
  item: CounterItemRecommendation,
  hero: HeroRecord,
): boolean {
  const roles = new Set(hero.roles.map((r) => r.toLowerCase()));
  const spec = hero.speciality.join(" ").toLowerCase();
  const isMage = roles.has("mage") || spec.includes("magic damage");
  const isTankOrSupport = roles.has("tank") || roles.has("support");
  const isPhys =
    roles.has("marksman") ||
    roles.has("assassin") ||
    (roles.has("fighter") && !isMage);

  const rec = item.recommendedFor.toLowerCase();
  if (rec.includes("mage") || rec.includes("magic")) {
    return isMage;
  }
  if (rec.includes("tank") || rec.includes("roam") || rec.includes("exp")) {
    return isTankOrSupport || roles.has("fighter");
  }
  if (rec.includes("marksman") || rec.includes("physical") || rec.includes("assassin")) {
    return isPhys;
  }
  return true;
}

export interface BuildFightPlanInput {
  bundle: BootBundle;
  allySlotIds: readonly (number | null)[];
  allySlotLanes: readonly (LaneSlug | null)[];
  enemySlotIds: readonly (number | null)[];
  enemySlotLanes: readonly (LaneSlug | null)[];
  rankTier: string;
  daysWindow: number;
  heroBuilds?: HeroBuildsBundle | null;
  refCatalog?: ReferenceCatalogBundle | null;
  heroDetails?: HeroDetailsBundle | null;
  maxFocus?: number;
  maxAvoid?: number;
}

export function buildFightPlan(input: BuildFightPlanInput): FightPlanSummary {
  const {
    bundle,
    allySlotIds,
    allySlotLanes,
    enemySlotIds,
    enemySlotLanes,
    rankTier,
    daysWindow,
    heroBuilds = null,
    refCatalog = null,
    heroDetails = null,
    maxFocus = 3,
    maxAvoid = 2,
  } = input;

  const sliceKey = `${rankTier}:${daysWindow}`;
  const slotDefaultLanes: readonly LaneSlug[] = ["exp", "mid", "roam", "jungle", "gold"];

  const allies: { slotIdx: number; heroId: number; hero: HeroRecord; lane: LaneSlug }[] = [];
  for (let i = 0; i < 5; i += 1) {
    const hid = allySlotIds[i];
    if (hid === null || hid === undefined) continue;
    const hero = bundle.heroes[String(hid)];
    if (!hero) continue;
    const lane =
      normalizeLaneSlug(allySlotLanes[i]) ??
      normalizeLaneSlug(hero.primary_lane) ??
      slotDefaultLanes[i];
    allies.push({ slotIdx: i, heroId: hid, hero, lane });
  }

  const enemies: { heroId: number; hero: HeroRecord; lane: LaneSlug | null }[] = [];
  for (let i = 0; i < 5; i += 1) {
    const hid = enemySlotIds[i];
    if (hid === null || hid === undefined) continue;
    const hero = bundle.heroes[String(hid)];
    if (!hero) continue;
    const lane =
      normalizeLaneSlug(enemySlotLanes[i]) ?? normalizeLaneSlug(hero.primary_lane);
    enemies.push({ heroId: hid, hero, lane });
  }

  const enemyIds = enemies.map((e) => e.heroId);
  const rawChecklist = recommendCounterItems(enemyIds, bundle.heroes, refCatalog);
  const checklist: TeamCounterChecklistItem[] = rawChecklist.map((item) => ({
    ...item,
    suggestedBuyers: allies
      .map((a) => a.hero)
      .filter((h) => getPreferredBuyerLaneOrRole(item, h)),
  }));

  const allyPlans: AllyFightPlan[] = allies.map(({ slotIdx, heroId, hero, lane }) => {
    const allySkillText = getHeroSkillText(heroId, heroDetails);

    const targets: FightPlanTarget[] = enemies.map((en) => {
      const rAE = getMatrixScore(bundle.matrices, "counter", heroId, en.heroId, sliceKey);
      const rEA = getMatrixScore(bundle.matrices, "counter", en.heroId, heroId, sliceKey);
      const netEdge = 0.5 * (rAE.score - rEA.score);
      const observed = rAE.observed || rEA.observed;
      const sameLane = Boolean(en.lane && en.lane === lane);
      const label = classifyMatchupLabel(netEdge);
      const enemySkillText = getHeroSkillText(en.heroId, heroDetails);
      const fitTags = buildFitTags(hero, en.hero, label, sameLane, allySkillText, enemySkillText);
      return {
        enemyId: en.heroId,
        enemy: en.hero,
        enemyLane: en.lane,
        netEdge: Math.round(netEdge * 100000) / 100000,
        observed,
        label,
        sameLane,
        fitTags,
      };
    });

    const focusTargets = targets
      .filter((t) => t.netEdge > WATCH_THRESHOLD)
      .sort((a, b) => {
        if (b.netEdge !== a.netEdge) return b.netEdge - a.netEdge;
        if (a.sameLane !== b.sameLane) return a.sameLane ? -1 : 1;
        if (a.observed !== b.observed) return a.observed ? -1 : 1;
        return a.enemyId - b.enemyId;
      })
      .slice(0, maxFocus);

    const avoidTargets = targets
      .filter((t) => t.netEdge <= WATCH_THRESHOLD)
      .sort((a, b) => {
        if (a.netEdge !== b.netEdge) return a.netEdge - b.netEdge;
        if (a.observed !== b.observed) return a.observed ? -1 : 1;
        return a.enemyId - b.enemyId;
      })
      .slice(0, maxAvoid);

    const fullBuild = heroBuilds?.full_builds?.heroes?.[String(heroId)]?.[0] ?? null;
    const buildSwaps =
      enemyIds.length > 0 && heroBuilds
        ? suggestBuildSwapsForAlly(
            hero,
            lane,
            enemyIds,
            bundle.heroes,
            fullBuild,
            heroBuilds,
            refCatalog,
            3,
          )
        : [];

    return {
      allyId: heroId,
      ally: hero,
      slotIdx,
      assignedLane: lane,
      focusTargets,
      avoidTargets,
      buildSwaps,
    };
  });

  return {
    allyCount: allies.length,
    enemyCount: enemies.length,
    isComplete5v5: allies.length === 5 && enemies.length === 5,
    allyPlans,
    checklist,
  };
}
