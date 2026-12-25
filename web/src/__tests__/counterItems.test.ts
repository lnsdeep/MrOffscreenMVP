import { describe, expect, it } from "vitest";
import heroesJson from "../../../data/web/heroes.min.json";
import heroBuildsJson from "../../../data/web/hero_builds.min.json";
import catalogJson from "../../../data/web/reference_catalog.min.json";
import type {
  HeroBuildsBundle,
  HeroesBundle,
  ReferenceCatalogBundle,
} from "../data/types";
import {
  recommendCounterItems,
  suggestBuildSwapsForAlly,
} from "../engine/counterItems";

describe("counterItems — enemy-triggered counter equipment", () => {
  const heroes = heroesJson as unknown as HeroesBundle;
  const catalog = catalogJson as unknown as ReferenceCatalogBundle;
  const builds = heroBuildsJson as unknown as HeroBuildsBundle;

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

  it("suggests rule-based non-boot build swaps for Miya against Estes and Tigreal", () => {
    const miyaId = findHeroId("Miya");
    const miya = heroes[String(miyaId)];
    const fullBuild = builds.full_builds?.heroes?.[String(miyaId)]?.[0];
    expect(fullBuild).toBeDefined();

    const swaps = suggestBuildSwapsForAlly(
      miya,
      "gold",
      [findHeroId("Estes"), findHeroId("Tigreal")],
      heroes,
      fullBuild,
      builds,
      catalog,
      3,
    );
    expect(swaps.length).toBeGreaterThanOrEqual(1);
    const coveredIds = new Set(
      swaps.filter((s) => s.status === "covered").map((s) => s.targetItem.equipId),
    );
    for (const sw of swaps) {
      if (sw.status === "swap") {
        expect(sw.replaceItem?.cat).not.toBe("Movement");
        expect(coveredIds.has(sw.replaceItem?.id ?? -1)).toBe(false);
        expect(sw.buildQuery).toContain("i=");
        const rawIds = decodeURIComponent(sw.buildQuery!.split("i=")[1].split("&")[0]);
        expect(rawIds.split(",").filter(Boolean)).toHaveLength(6);
      }
    }
    const targetNames = swaps.map((s) => s.targetItem.name);
    expect(targetNames).toContain("Sea Halberd");
  });
});
