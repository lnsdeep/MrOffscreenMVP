import type { ReferenceItem } from "../data/types";

export const EQUIP_CATEGORIES = [
  "all",
  "Attack",
  "Magic",
  "Defense",
  "Movement",
  "Jungle",
  "Roam",
] as const;

export const EQUIP_TIERS = ["completed", "mid", "basic", "all"] as const;

export type EquipSort = "popular" | "gold-desc" | "gold-asc" | "name";

export const EQUIP_SORTS: ReadonlyArray<{ id: EquipSort; label: string }> = [
  { id: "popular", label: "Popular" },
  { id: "gold-desc", label: "Gold: High → Low" },
  { id: "gold-asc", label: "Gold: Low → High" },
  { id: "name", label: "Name A–Z" },
];

/**
 * Identifies non-standard equipment items (potions, 0g/unpriced items, non-salable
 * hero-interaction toggles) so they sink below purchasable items in Popular & Gold sorts.
 */
export function isSpecialEquipment(item: ReferenceItem): boolean {
  if (typeof item.is_special === "boolean") {
    return item.is_special;
  }
  if (item.gold === null || item.gold <= 0) {
    return true;
  }
  if ((item.salability || "").trim().toLowerCase() === "no") {
    return true;
  }
  return item.name.toLowerCase().includes("potion");
}

export interface EquipmentFilterOptions {
  query: string;
  category: string;
  tier: string;
  sortBy: EquipSort;
}

export function filterAndSortEquipment(
  items: ReadonlyArray<ReferenceItem>,
  options: EquipmentFilterOptions,
): ReferenceItem[] {
  const q = options.query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (options.category !== "all" && item.cat !== options.category) return false;
    if (options.tier !== "all" && item.tier !== options.tier) return false;
    if (q) {
      const hay = `${item.name} ${item.stats} ${item.passive} ${item.cat}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (options.sortBy === "name") {
      return a.name.localeCompare(b.name);
    }

    const aSpec = isSpecialEquipment(a) ? 1 : 0;
    const bSpec = isSpecialEquipment(b) ? 1 : 0;
    if (aSpec !== bSpec) {
      return aSpec - bSpec;
    }

    const aPop = a.popular_score ?? 0;
    const bPop = b.popular_score ?? 0;
    const aHeroes = a.hero_count ?? 0;
    const bHeroes = b.hero_count ?? 0;
    const aGold = a.gold ?? 0;
    const bGold = b.gold ?? 0;

    if (options.sortBy === "gold-desc") {
      if (bGold !== aGold) return bGold - aGold;
      if (bPop !== aPop) return bPop - aPop;
      return a.name.localeCompare(b.name);
    }

    if (options.sortBy === "gold-asc") {
      if (aGold !== bGold) return aGold - bGold;
      if (bPop !== aPop) return bPop - aPop;
      return a.name.localeCompare(b.name);
    }

    // Default: "popular"
    if (bPop !== aPop) return bPop - aPop;
    if (bHeroes !== aHeroes) return bHeroes - aHeroes;
    if (bGold !== aGold) return bGold - aGold;
    return a.name.localeCompare(b.name);
  });
}
