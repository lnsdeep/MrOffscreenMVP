import { describe, expect, it } from "vitest";
import heroesJson from "../../../data/web/heroes.min.json";
import catalogJson from "../../../data/web/reference_catalog.min.json";
import type { HeroesBundle, ReferenceCatalogBundle } from "../data/types";
import { recommendCounterItems } from "../engine/counterItems";

describe("counterItems — enemy-triggered counter equipment", () => {
  const heroes = heroesJson as unknown as HeroesBundle;
  const catalog = catalogJson as unknown as ReferenceCatalogBundle;

  const findHeroId = (name: string): number => {
    const found = Object.values(heroes).find(
      (h) => h.name.toLowerCase() === name.toLowerCase(),
    );
    if (!found) throw new Error(`Hero not found: ${name}`);
    return found.id;
  };

  it("recommends Anti-Heal (Lifebane), HP-Shred/Pen, and Blade Armor against healer + tank + marksman", () => {
    const recs = recommendCounterItems(
      [findHeroId("Estes"), findHeroId("Tigreal"), findHeroId("Miya")],
      heroes,
      catalog,
    );
    const names = recs.map((r) => r.name);
    expect(names).toContain("Dominance Ice");
    expect(names).toContain("Sea Halberd");
    expect(names).toContain("Glowing Wand");
    expect(names).toContain("Demon Hunter Sword");
    expect(names).toContain("Malefic Roar");
    expect(names).toContain("Blade Armor");

    const domIce = recs.find((r) => r.name === "Dominance Ice")!;
    expect(domIce.reasons).toContain("Estes");
    expect(domIce.tag).toMatch(/Anti-Heal/i);
  });

  it("returns empty array when no enemy heroes are locked", () => {
    expect(recommendCounterItems([], heroes, catalog)).toEqual([]);
  });
});
