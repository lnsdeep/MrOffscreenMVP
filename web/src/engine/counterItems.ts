import type {
  BuildItemRef,
  FullHeroBuild,
  HeroBuildsBundle,
  HeroRecord,
  HeroesBundle,
  LaneSlug,
  ReferenceCatalogBundle,
  ReferenceItem,
} from "../data/types";
import { serializeBuildQuery } from "./buildStats";

export interface CounterItemRecommendation {
  equipId: number;
  name: string;
  gold: number | null;
  category: string;
  icon: string;
  iconUrl: string;
  tag: string;
  recommendedFor: string;
  reasons: string[];
  passiveSummary: string;
  priority: number;
  item?: ReferenceItem;
}

const KNOWN_HEAL_SUSTAIN_HEROES = new Set([
  "estes",
  "floryn",
  "angela",
  "rafaela",
  "uranus",
  "ruby",
  "alice",
  "yu zhong",
  "esmeralda",
  "mathilda",
  "alucard",
  "thamuz",
  "alpha",
  "balmond",
  "dyrroth",
  "hilda",
  "terizla",
  "cici",
  "gatotkaca",
  "khaleed",
  "fredrinn",
  "barats",
]);

const KNOWN_BASIC_ATTACK_CRIT_HEROES = new Set([
  "miya",
  "layla",
  "hanabi",
  "moskov",
  "melissa",
  "claude",
  "wanwan",
  "bruno",
  "lesley",
  "irithel",
  "karrie",
  "natan",
  "beatrix",
  "obsidia",
  "argus",
  "sun",
  "zilong",
  "aulus",
  "freya",
  "masha",
]);

const KNOWN_SKILL_PHYS_HEROES = new Set([
  "fanny",
  "ling",
  "lancelot",
  "hayabusa",
  "saber",
  "gusion",
  "paquito",
  "chou",
  "dyrroth",
  "martis",
  "lapu-lapu",
  "arlot",
  "arlott",
  "benedetta",
  "nolan",
  "suyou",
  "granger",
  "brody",
  "clint",
  "lukas",
]);

interface ItemRuleMeta {
  id: number;
  fallbackName: string;
  fallbackCat: string;
  fallbackGold: number | null;
  tag: string;
  recommendedFor: string;
  passiveSummary: string;
}

const COUNTER_RULES_ITEMS: Record<string, ItemRuleMeta> = {
  seaHalberd: {
    id: 3013,
    fallbackName: "Sea Halberd",
    fallbackCat: "Attack",
    fallbackGold: 2050,
    tag: "Anti-Heal (Lifebane)",
    recommendedFor: "Marksman / Physical",
    passiveSummary: "Reduces enemy Shield & HP Regen to 60% for 3s; +8% dmg vs higher Max HP.",
  },
  glowingWand: {
    id: 3105,
    fallbackName: "Glowing Wand",
    fallbackCat: "Magic",
    fallbackGold: 2150,
    tag: "Anti-Heal (Lifebane)",
    recommendedFor: "Mage / Magic",
    passiveSummary: "Burns targets for 1% Max HP/s and reduces Shield & HP Regen via Lifebane.",
  },
  dominanceIce: {
    id: 3206,
    fallbackName: "Dominance Ice",
    fallbackCat: "Defense",
    fallbackGold: 2010,
    tag: "Anti-Heal (Lifebane)",
    recommendedFor: "Tank / Roam / EXP",
    passiveSummary: "Grants Physical & Magic Defense near enemies and applies Lifebane anti-heal.",
  },
  dhs: {
    id: 2006,
    fallbackName: "Demon Hunter Sword",
    fallbackCat: "Attack",
    fallbackGold: 2180,
    tag: "HP-Shred / Anti-Tank",
    recommendedFor: "Marksman / ASPD Fighter",
    passiveSummary: "Basic Attacks deal 8% of target's current HP as extra Physical Damage.",
  },
  maleficRoar: {
    id: 3001,
    fallbackName: "Malefic Roar",
    fallbackCat: "Attack",
    fallbackGold: 2060,
    tag: "Armor Pen / Anti-Tank",
    recommendedFor: "Physical Carry / Assassin",
    passiveSummary: "+30% Physical Penetration plus bonus pen scaling vs enemy Physical Defense.",
  },
  divineGlaive: {
    id: 3101,
    fallbackName: "Divine Glaive",
    fallbackCat: "Magic",
    fallbackGold: 1970,
    tag: "Magic Pen / Anti-Tank",
    recommendedFor: "Mage / Magic Carry",
    passiveSummary: "Bonus Magic Penetration scaling against high Magic Defense targets (up to +20%).",
  },
  wishingLantern: {
    id: 2112,
    fallbackName: "Wishing Lantern",
    fallbackCat: "Magic",
    fallbackGold: 2250,
    tag: "HP-Shred / Anti-Tank",
    recommendedFor: "Mage / Sustained DPS",
    passiveSummary: "Every 800 Magic Damage summons Butterfly Goddess to deal % HP damage.",
  },
  athenasShield: {
    id: 3205,
    fallbackName: "Athena's Shield",
    fallbackCat: "Defense",
    fallbackGold: 2150,
    tag: "Anti-Magic Burst",
    recommendedFor: "Tank / EXP / Carry (late)",
    passiveSummary: "Reduces incoming Magic Damage by 25% for 3s upon taking magic burst.",
  },
  radiantArmor: {
    id: 3210,
    fallbackName: "Radiant Armor",
    fallbackCat: "Defense",
    fallbackGold: 1880,
    tag: "Anti-Sustained Magic",
    recommendedFor: "Tank / EXP / Roam",
    passiveSummary: "Taking Magic Damage stacks up to 6 times for bonus Magic Defense.",
  },
  roseGoldMeteor: {
    id: 3012,
    fallbackName: "Rose Gold Meteor",
    fallbackCat: "Attack",
    fallbackGold: 2030,
    tag: "Anti-Magic Burst",
    recommendedFor: "Marksman / Fighter",
    passiveSummary: "Converts extra Physical Attack into Hybrid Defense + Lifeline shield at low HP.",
  },
  bladeArmor: {
    id: 2207,
    fallbackName: "Blade Armor",
    fallbackCat: "Defense",
    fallbackGold: 1910,
    tag: "Anti-Crit / Basic Attack",
    recommendedFor: "Tank / Roam / EXP",
    passiveSummary: "Reflects incoming Basic Attack damage and reduces Crit Damage taken.",
  },
  antiqueCuirass: {
    id: 3203,
    fallbackName: "Antique Cuirass",
    fallbackCat: "Defense",
    fallbackGold: 2170,
    tag: "Anti-Physical Skill",
    recommendedFor: "Tank / Roam / EXP",
    passiveSummary: "Reduces attacker's Physical Damage by 6% per stack (up to 3) when hit by skills.",
  },
  winterCrown: {
    id: 2107,
    fallbackName: "Winter Crown",
    fallbackCat: "Magic",
    fallbackGold: 1910,
    tag: "Anti-Burst Active",
    recommendedFor: "Mage / Marksman / Flex",
    passiveSummary: "Active Frozen makes you temporarily untargetable and immune to all damage.",
  },
};

function isSustainOrHealer(hero: HeroRecord): boolean {
  const lower = hero.name.toLowerCase();
  if (KNOWN_HEAL_SUSTAIN_HEROES.has(lower)) return true;
  if (hero.roles.includes("Support")) return true;
  return hero.speciality.some((sp) => /regen|heal|guard/i.test(sp));
}

function isHighHpTank(hero: HeroRecord): boolean {
  return hero.roles.includes("Tank") || (hero.ability[0] ?? 0) >= 70;
}

function isMagicThreat(hero: HeroRecord): boolean {
  return (
    hero.roles.includes("Mage") ||
    hero.speciality.some((sp) => /magic damage/i.test(sp))
  );
}

function isBasicAttackThreat(hero: HeroRecord): boolean {
  const lower = hero.name.toLowerCase();
  return KNOWN_BASIC_ATTACK_CRIT_HEROES.has(lower) || hero.roles.includes("Marksman");
}

function isSkillPhysThreat(hero: HeroRecord): boolean {
  const lower = hero.name.toLowerCase();
  return (
    KNOWN_SKILL_PHYS_HEROES.has(lower) ||
    (hero.roles.includes("Assassin") && !hero.roles.includes("Mage"))
  );
}

/**
 * Generates deterministic counter-equipment recommendations from locked enemy heroes,
 * strictly grounded in official equipment passives/stats.
 */
export function recommendCounterItems(
  enemyIds: readonly number[],
  heroes: HeroesBundle,
  catalog?: ReferenceCatalogBundle | null,
): CounterItemRecommendation[] {
  const enemies = enemyIds
    .map((id) => heroes[String(id)])
    .filter((h): h is HeroRecord => Boolean(h));

  if (enemies.length === 0) {
    return [];
  }

  const itemById = new Map<number, ReferenceItem>(
    (catalog?.items ?? []).map((it) => [it.id, it]),
  );

  const healers = enemies.filter(isSustainOrHealer);
  const tanks = enemies.filter(isHighHpTank);
  const mages = enemies.filter(isMagicThreat);
  const basicAttackers = enemies.filter(isBasicAttackThreat);
  const skillPhys = enemies.filter(isSkillPhysThreat);

  const picks = new Map<number, CounterItemRecommendation>();

  const add = (meta: ItemRuleMeta, matchedHeroes: HeroRecord[], priority: number) => {
    if (matchedHeroes.length === 0) return;
    const item = itemById.get(meta.id);
    const names = matchedHeroes.map((h) => h.name);
    const existing = picks.get(meta.id);
    if (existing) {
      for (const n of names) {
        if (!existing.reasons.includes(n)) existing.reasons.push(n);
      }
      existing.priority = Math.max(existing.priority, priority);
      return;
    }
    picks.set(meta.id, {
      equipId: meta.id,
      name: item?.name ?? meta.fallbackName,
      gold: item ? item.gold : meta.fallbackGold,
      category: item?.cat ?? meta.fallbackCat,
      icon: item?.icon ?? "",
      iconUrl: item?.icon_url ?? "",
      tag: meta.tag,
      recommendedFor: meta.recommendedFor,
      reasons: names,
      passiveSummary: meta.passiveSummary,
      priority,
      item,
    });
  };

  if (healers.length > 0) {
    const score = 100 + healers.length * 10;
    add(COUNTER_RULES_ITEMS.dominanceIce, healers, score);
    add(COUNTER_RULES_ITEMS.seaHalberd, healers, score - 1);
    add(COUNTER_RULES_ITEMS.glowingWand, healers, score - 2);
  }

  if (tanks.length > 0) {
    const score = 80 + tanks.length * 8;
    add(COUNTER_RULES_ITEMS.maleficRoar, tanks, score);
    add(COUNTER_RULES_ITEMS.dhs, tanks, score - 1);
    add(COUNTER_RULES_ITEMS.divineGlaive, tanks, score - 2);
    if (tanks.length >= 2) {
      add(COUNTER_RULES_ITEMS.wishingLantern, tanks, score - 3);
    }
  }

  if (mages.length > 0) {
    const score = 70 + mages.length * 7;
    add(COUNTER_RULES_ITEMS.athenasShield, mages, score);
    add(COUNTER_RULES_ITEMS.radiantArmor, mages, score - 1);
    add(COUNTER_RULES_ITEMS.roseGoldMeteor, mages, score - 2);
  }

  if (basicAttackers.length > 0) {
    const score = 65 + basicAttackers.length * 7;
    add(COUNTER_RULES_ITEMS.bladeArmor, basicAttackers, score);
  }

  if (skillPhys.length > 0) {
    const score = 62 + skillPhys.length * 6;
    add(COUNTER_RULES_ITEMS.antiqueCuirass, skillPhys, score);
    if (skillPhys.length >= 1) {
      add(COUNTER_RULES_ITEMS.winterCrown, skillPhys, score - 4);
    }
  }

  return Array.from(picks.values()).sort(
    (a, b) => b.priority - a.priority || a.name.localeCompare(b.name),
  );
}

export interface BuildSwapSuggestion {
  status: "swap" | "covered";
  targetItem: CounterItemRecommendation;
  replaceIndex: number | null;
  replaceItem: BuildItemRef | null;
  reasons: string[];
  buildQuery: string | null;
}

function getAllyPreferredCounterIds(hero: HeroRecord): Set<number> {
  const roles = new Set(hero.roles.map((r) => r.toLowerCase()));
  const spec = hero.speciality.join(" ").toLowerCase();
  const isMage = roles.has("mage") || spec.includes("magic damage");
  const isTankOrSupport = roles.has("tank") || roles.has("support");
  const isMarksman = roles.has("marksman");
  const isAssassin = roles.has("assassin");
  const isFighter = roles.has("fighter");

  // Tank/Fighter hybrids (e.g. Terizla, Fredrinn, Barats, Baxia) prioritize frontline tank counter items
  // rather than swapping out tank items for Marksman items like Demon Hunter Sword.
  if (isTankOrSupport && !isMarksman && !isAssassin) {
    return new Set([3206, 3205, 3210, 2207, 3203]);
  }
  if (isMage && !isMarksman && !isAssassin && !isFighter) {
    return new Set([3105, 3101, 2112, 2107, 3205]);
  }
  if (isFighter && !isMarksman && !isAssassin) {
    return new Set([3206, 3013, 3001, 3205, 3210, 3203, 3012]);
  }
  return new Set([3013, 3001, 2006, 3012, 2107, 3205]);
}

/**
 * Generates rule-based situational swap suggestions for an allied hero's real 6-item build
 * against the locked enemy draft. Explicitly labeled as a rule-based suggestion (not ML).
 */
export function suggestBuildSwapsForAlly(
  allyHero: HeroRecord,
  allyLane: LaneSlug,
  enemyIds: readonly number[],
  heroes: HeroesBundle,
  fullBuild: FullHeroBuild | null | undefined,
  buildsBundle: HeroBuildsBundle | null | undefined,
  catalog?: ReferenceCatalogBundle | null,
  maxSwaps = 3,
): BuildSwapSuggestion[] {
  if (!fullBuild || !buildsBundle || fullBuild.items.length === 0 || enemyIds.length === 0) {
    return [];
  }

  const allRecs = recommendCounterItems(enemyIds, heroes, catalog);
  const preferredIds = getAllyPreferredCounterIds(allyHero);
  const matching = allRecs.filter((rec) => preferredIds.has(rec.equipId));
  if (matching.length === 0) {
    return [];
  }

  const currentItems = fullBuild.items;
  const currentSet = new Set(currentItems);
  const coreSet = new Set(fullBuild.core);
  // Never overwrite an item that already counters the locked enemy team.
  const protectedIds = new Set(matching.map((r) => r.equipId));

  // Pick non-boot, non-core, non-protected items from the back of the build first.
  const candidateIndices: number[] = [];
  for (let i = currentItems.length - 1; i >= 0; i -= 1) {
    const id = currentItems[i];
    const it = buildsBundle.items[String(id)];
    if (!it || it.cat === "Movement" || protectedIds.has(id)) continue;
    if (!coreSet.has(id)) candidateIndices.push(i);
  }
  for (let i = currentItems.length - 1; i >= 0; i -= 1) {
    const id = currentItems[i];
    const it = buildsBundle.items[String(id)];
    if (!it || it.cat === "Movement" || protectedIds.has(id)) continue;
    if (coreSet.has(id) && !candidateIndices.includes(i)) {
      candidateIndices.push(i);
    }
  }

  const usedIndices = new Set<number>();
  const suggestions: BuildSwapSuggestion[] = [];

  for (const rec of matching) {
    if (suggestions.length >= maxSwaps) break;
    if (currentSet.has(rec.equipId)) {
      suggestions.push({
        status: "covered",
        targetItem: rec,
        replaceIndex: null,
        replaceItem: null,
        reasons: rec.reasons,
        buildQuery: null,
      });
      continue;
    }

    const replaceIdx = candidateIndices.find((idx) => !usedIndices.has(idx));
    if (replaceIdx === undefined) continue;
    usedIndices.add(replaceIdx);
    const replaceItem = buildsBundle.items[String(currentItems[replaceIdx])] ?? null;
    const swappedIds = [...currentItems];
    swappedIds[replaceIdx] = rec.equipId;
    const buildQuery = serializeBuildQuery({
      heroId: allyHero.id,
      lane: allyLane,
      spellId: fullBuild.spell_id,
      emblemId: fullBuild.emblem_id,
      talentIds: [
        fullBuild.talents[0] ?? null,
        fullBuild.talents[1] ?? null,
        fullBuild.talents[2] ?? null,
      ],
      itemIds: [
        swappedIds[0] ?? null,
        swappedIds[1] ?? null,
        swappedIds[2] ?? null,
        swappedIds[3] ?? null,
        swappedIds[4] ?? null,
        swappedIds[5] ?? null,
      ],
    });
    suggestions.push({
      status: "swap",
      targetItem: rec,
      replaceIndex: replaceIdx,
      replaceItem,
      reasons: rec.reasons,
      buildQuery,
    });
  }

  return suggestions;
}
