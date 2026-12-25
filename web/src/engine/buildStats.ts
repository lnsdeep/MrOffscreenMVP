import type {
  HeroesBundle,
  LaneSlug,
  ReferenceCatalogBundle,
  ReferenceEmblem,
  ReferenceItem,
  ReferenceSpell,
  ReferenceTalent,
} from "../data/types";

export interface BuildStatTotals {
  totalGold: number;
  physicalAttack: number;
  magicPower: number;
  adaptiveAttack: number;
  attackSpeedPct: number;
  critChancePct: number;
  critDamagePct: number;
  physicalPenFlat: number;
  magicPenFlat: number;
  adaptivePenFlat: number;
  lifestealPct: number;
  spellVampPct: number;
  hybridLifestealPct: number;
  maxHp: number;
  mana: number;
  hpRegen: number;
  manaRegen: number;
  physicalDefense: number;
  magicDefense: number;
  cdrPct: number;
  cdrCapPct: number;
  cdrEffectivePct: number;
  cdrOverCap: boolean;
  critOverCap: boolean;
  moveSpeedFlat: number;
  moveSpeedPct: number;
  slowReductionPct: number;
  critDamageReductionPct: number;
  healingEffectPct: number;
  activePassives: Array<{ source: string; text: string; kind: "item" | "talent" }>;
  unparsedLines: string[];
}

export interface CustomBuildState {
  heroId: number | null;
  lane: LaneSlug | null;
  spellId: number | null;
  emblemId: number | null;
  talentIds: [string | null, string | null, string | null];
  itemIds: (number | null)[];
}

export const EMPTY_CUSTOM_BUILD: CustomBuildState = {
  heroId: null,
  lane: null,
  spellId: null,
  emblemId: null,
  talentIds: [null, null, null],
  itemIds: [null, null, null, null, null, null],
};

function createZeroTotals(): BuildStatTotals {
  return {
    totalGold: 0,
    physicalAttack: 0,
    magicPower: 0,
    adaptiveAttack: 0,
    attackSpeedPct: 0,
    critChancePct: 0,
    critDamagePct: 0,
    physicalPenFlat: 0,
    magicPenFlat: 0,
    adaptivePenFlat: 0,
    lifestealPct: 0,
    spellVampPct: 0,
    hybridLifestealPct: 0,
    maxHp: 0,
    mana: 0,
    hpRegen: 0,
    manaRegen: 0,
    physicalDefense: 0,
    magicDefense: 0,
    cdrPct: 0,
    cdrCapPct: 40,
    cdrEffectivePct: 0,
    cdrOverCap: false,
    critOverCap: false,
    moveSpeedFlat: 0,
    moveSpeedPct: 0,
    slowReductionPct: 0,
    critDamageReductionPct: 0,
    healingEffectPct: 0,
    activePassives: [],
    unparsedLines: [],
  };
}

/**
 * Parses a single official Moonton stat line (covers all 23 unique patterns in
 * equipment.csv + emblems.csv Lv. 60 attributes).
 */
export function applyStatLine(totals: BuildStatTotals, rawLine: string): boolean {
  const line = rawLine.trim();
  if (!line) return true;

  const m = line.match(/^([+-]?\d+(?:\.\d+)?)(%?)\s*(.+)$/);
  if (!m) {
    totals.unparsedLines.push(line);
    return false;
  }

  const val = Number.parseFloat(m[1]);
  const isPct = m[2] === "%";
  const label = m[3].trim().toLowerCase();

  if (!Number.isFinite(val)) {
    totals.unparsedLines.push(line);
    return false;
  }

  switch (label) {
    case "extra physical attack":
    case "physical attack":
      totals.physicalAttack += val;
      return true;
    case "magic power":
      totals.magicPower += val;
      return true;
    case "adaptive attack":
      totals.adaptiveAttack += val;
      return true;
    case "extra attack speed":
    case "attack speed":
      totals.attackSpeedPct += val;
      return true;
    case "crit chance":
      totals.critChancePct += val;
      return true;
    case "crit damage":
      totals.critDamagePct += val;
      return true;
    case "physical penetration":
      totals.physicalPenFlat += val;
      return true;
    case "magic penetration":
      totals.magicPenFlat += val;
      return true;
    case "adaptive penetration":
      totals.adaptivePenFlat += val;
      return true;
    case "lifesteal":
      totals.lifestealPct += val;
      return true;
    case "spell vamp":
      totals.spellVampPct += val;
      return true;
    case "hybrid lifesteal":
      totals.hybridLifestealPct += val;
      return true;
    case "extra max hp":
    case "max hp":
      totals.maxHp += val;
      return true;
    case "mana":
      totals.mana += val;
      return true;
    case "hp regen":
      totals.hpRegen += val;
      return true;
    case "mana regen":
      totals.manaRegen += val;
      return true;
    case "extra physical defense":
    case "physical defense":
      totals.physicalDefense += val;
      return true;
    case "extra magic defense":
    case "magic defense":
      totals.magicDefense += val;
      return true;
    case "cooldown reduction":
      totals.cdrPct += val;
      return true;
    case "movement speed":
      if (isPct) {
        totals.moveSpeedPct += val;
      } else {
        totals.moveSpeedFlat += val;
      }
      return true;
    case "slow reduction":
      totals.slowReductionPct += val;
      return true;
    case "crit damage reduction":
      totals.critDamageReductionPct += val;
      return true;
    case "healing effect":
      totals.healingEffectPct += val;
      return true;
    default:
      totals.unparsedLines.push(line);
      return false;
  }
}

/**
 * Deterministic flat bonuses for unconditional Tier 1 / Tier 2 emblem talents.
 * Conditional/proc talents are intentionally NOT summed and appear in activePassives.
 */
const STATIC_TALENT_BONUSES: Record<string, (t: BuildStatTotals) => void> = {
  t1_agility: (t) => {
    t.moveSpeedPct += 4;
  },
  t1_fatal: (t) => {
    t.critChancePct += 5;
    t.critDamagePct += 5;
  },
  t1_firmness: (t) => {
    t.physicalDefense += 8;
    t.magicDefense += 8;
  },
  t1_inspire: (t) => {
    t.cdrPct += 5;
    t.manaRegen += 2;
  },
  t1_rupture: (t) => {
    t.adaptivePenFlat += 5;
  },
  t1_swift: (t) => {
    t.attackSpeedPct += 10;
  },
  t1_thrill: (t) => {
    t.adaptiveAttack += 16;
  },
  t1_vitality: (t) => {
    t.maxHp += 225;
  },
  t2_seasoned_hunter: () => {
    // Conditional vs Jungle/Lord/Turtle
  },
};

export function aggregateBuildStats(params: {
  items: Array<ReferenceItem | undefined>;
  emblem?: ReferenceEmblem;
  talents?: Array<ReferenceTalent | undefined>;
}): BuildStatTotals {
  const totals = createZeroTotals();
  let hasEnchantedTalisman = false;
  const seenPassives = new Set<string>();

  for (const item of params.items) {
    if (!item) continue;
    totals.totalGold += item.gold ?? 0;
    if (item.name.toLowerCase().includes("enchanted talisman")) {
      hasEnchantedTalisman = true;
    }
    if (item.stats) {
      for (const line of item.stats.split(/\r?\n/)) {
        applyStatLine(totals, line);
      }
    }
    if (item.passive) {
      const key = `${item.name}:${item.passive}`;
      if (!seenPassives.has(key)) {
        seenPassives.add(key);
        totals.activePassives.push({
          source: item.name,
          text: item.passive,
          kind: "item",
        });
      }
    }
  }

  if (params.emblem?.attr) {
    for (const line of params.emblem.attr.split(/\r?\n/)) {
      applyStatLine(totals, line);
    }
  }

  if (params.talents) {
    for (const talent of params.talents) {
      if (!talent) continue;
      const bonusFn = STATIC_TALENT_BONUSES[talent.id];
      if (bonusFn) {
        bonusFn(totals);
      }
      if (talent.desc) {
        totals.activePassives.push({
          source: `${talent.name} (T${talent.tier})`,
          text: talent.desc,
          kind: "talent",
        });
      }
    }
  }

  // Cap calculations (MLBB official CDR cap = 40%, or 45% with Enchanted Talisman)
  totals.cdrCapPct = hasEnchantedTalisman ? 45 : 40;
  totals.cdrOverCap = totals.cdrPct > totals.cdrCapPct;
  totals.cdrEffectivePct = Math.min(totals.cdrPct, totals.cdrCapPct);
  totals.critOverCap = totals.critChancePct > 100;

  return totals;
}

const VALID_LANES = new Set<LaneSlug>(["exp", "mid", "roam", "jungle", "gold"]);

export function serializeBuildQuery(state: CustomBuildState): string {
  const params = new URLSearchParams();
  if (state.heroId !== null) params.set("h", String(state.heroId));
  if (state.lane) params.set("l", state.lane);
  if (state.spellId !== null) params.set("s", String(state.spellId));
  if (state.emblemId !== null) params.set("e", String(state.emblemId));
  const cleanTalents = state.talentIds.filter(Boolean) as string[];
  if (cleanTalents.length > 0) params.set("t", cleanTalents.join(","));
  const cleanItems = state.itemIds.filter((x): x is number => x !== null);
  if (cleanItems.length > 0) params.set("i", cleanItems.join(","));
  const str = params.toString();
  return str ? `?${str}` : "";
}

export function parseBuildQuery(
  search: string,
  heroes: HeroesBundle,
  catalog: ReferenceCatalogBundle | null,
): CustomBuildState {
  const params = new URLSearchParams(search);
  const heroRaw = params.get("h");
  const heroId =
    heroRaw && /^\d+$/.test(heroRaw) && heroRaw in heroes
      ? Number.parseInt(heroRaw, 10)
      : null;

  const laneRaw = (params.get("l") || "").trim().toLowerCase() as LaneSlug;
  const lane = VALID_LANES.has(laneRaw) ? laneRaw : null;

  const spellMap = new Set<number>(
    (catalog?.spells ?? []).map((s: ReferenceSpell) => s.id),
  );
  const spellRaw = params.get("s");
  const parsedSpell = spellRaw && /^\d+$/.test(spellRaw) ? Number.parseInt(spellRaw, 10) : null;
  const spellId =
    parsedSpell !== null && (!catalog || spellMap.has(parsedSpell)) ? parsedSpell : null;

  const emblemMap = new Set<number>(
    (catalog?.emblems ?? []).map((e: ReferenceEmblem) => e.id),
  );
  const emblemRaw = params.get("e");
  const parsedEmblem =
    emblemRaw && /^\d+$/.test(emblemRaw) ? Number.parseInt(emblemRaw, 10) : null;
  const emblemId =
    parsedEmblem !== null && (!catalog || emblemMap.has(parsedEmblem)) ? parsedEmblem : null;

  const talentById = new Map<string, ReferenceTalent>(
    (catalog?.talents ?? []).map((t) => [t.id, t]),
  );
  const talentIds: [string | null, string | null, string | null] = [null, null, null];
  const tRaw = params.get("t");
  if (tRaw) {
    for (const part of tRaw.split(",")) {
      const tid = part.trim();
      if (!tid) continue;
      if (catalog) {
        const info = talentById.get(tid);
        if (info && info.tier >= 1 && info.tier <= 3) {
          talentIds[info.tier - 1] = tid;
        }
      } else {
        const tierMatch = tid.match(/^t([123])_/);
        if (tierMatch) {
          talentIds[Number.parseInt(tierMatch[1], 10) - 1] = tid;
        }
      }
    }
  }

  const itemSet = new Set<number>((catalog?.items ?? []).map((it) => it.id));
  const itemIds: (number | null)[] = [null, null, null, null, null, null];
  const iRaw = params.get("i");
  if (iRaw) {
    let slot = 0;
    for (const part of iRaw.split(",")) {
      if (slot >= 6) break;
      const trimmed = part.trim();
      if (!/^\d+$/.test(trimmed)) continue;
      const id = Number.parseInt(trimmed, 10);
      if (!catalog || itemSet.has(id)) {
        itemIds[slot] = id;
        slot += 1;
      }
    }
  }

  return { heroId, lane, spellId, emblemId, talentIds, itemIds };
}
