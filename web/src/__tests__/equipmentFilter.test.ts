import { describe, expect, it } from "vitest";
import type { ReferenceItem } from "../data/types";
import { filterAndSortEquipment, isSpecialEquipment } from "../engine/equipmentFilter";

function makeItem(overrides: Partial<ReferenceItem>): ReferenceItem {
  return {
    id: 1,
    name: "Item",
    cat: "Attack",
    tier: "completed",
    gold: 2000,
    upgrade_cost: null,
    built_from: [],
    builds_into: [],
    stats: "",
    passive: "",
    salability: "Yes",
    availability: "All heroes",
    icon: "",
    icon_url: "",
    source: "official_cdn+fandom",
    is_stale: false,
    ...overrides,
  };
}

describe("equipmentFilter", () => {
  const sample: ReferenceItem[] = [
    makeItem({ id: 1010, name: "Power Potion", gold: 1500, salability: "No", is_special: true, popular_score: 0 }),
    makeItem({ id: 1111, name: "Throw Forbidden", cat: "Magic", gold: 0, salability: "No", is_special: true, popular_score: 0 }),
    makeItem({ id: 1001, name: "Dagger", tier: "basic", gold: 250, popular_score: 0 }),
    makeItem({ id: 3001, name: "Malefic Roar", gold: 2060, popular_score: 91.4, hero_count: 43, popular_rank: 2 }),
    makeItem({ id: 2302, name: "Tough Boots", cat: "Movement", gold: 720, popular_score: 171.0, hero_count: 94, popular_rank: 1 }),
    makeItem({ id: 3008, name: "Blade of Despair", gold: 3010, popular_score: 52.2, hero_count: 28, popular_rank: 3 }),
  ];

  it("identifies potions, 0g, and non-salable items as special", () => {
    expect(isSpecialEquipment(sample[0])).toBe(true);
    expect(isSpecialEquipment(sample[1])).toBe(true);
    expect(isSpecialEquipment(makeItem({ name: "Magic Potion", gold: 1500, salability: "Yes" }))).toBe(true);
    expect(isSpecialEquipment(sample[3])).toBe(false);
  });

  it("filters Completed + sorts Popular descending with special items sunk to bottom", () => {
    const out = filterAndSortEquipment(sample, {
      query: "",
      category: "all",
      tier: "completed",
      sortBy: "popular",
    });
    expect(out.map((i) => i.name)).toEqual([
      "Tough Boots",
      "Malefic Roar",
      "Blade of Despair",
      "Power Potion",
      "Throw Forbidden",
    ]);
  });

  it("keeps purchasable items ahead of 0g and potion items in Gold Low->High & High->Low", () => {
    const asc = filterAndSortEquipment(sample, {
      query: "",
      category: "all",
      tier: "completed",
      sortBy: "gold-asc",
    });
    expect(asc.map((i) => i.name)).toEqual([
      "Tough Boots",
      "Malefic Roar",
      "Blade of Despair",
      "Throw Forbidden",
      "Power Potion",
    ]);

    const desc = filterAndSortEquipment(sample, {
      query: "",
      category: "all",
      tier: "completed",
      sortBy: "gold-desc",
    });
    expect(desc.map((i) => i.name)).toEqual([
      "Blade of Despair",
      "Malefic Roar",
      "Tough Boots",
      "Power Potion",
      "Throw Forbidden",
    ]);
  });

  it("shows basic items when tier is switched to basic", () => {
    const out = filterAndSortEquipment(sample, {
      query: "",
      category: "all",
      tier: "basic",
      sortBy: "popular",
    });
    expect(out.map((i) => i.name)).toEqual(["Dagger"]);
  });
});
