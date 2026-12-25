import { describe, expect, it } from "vitest";
import heroesJson from "../../../data/web/heroes.min.json";
import { filterAndRankHeroes } from "../data/heroSearch";
import type { HeroesBundle } from "../data/types";

describe("heroSearch — cross-lane bypass & fuzzy matching", () => {
  const heroes = Object.values(heroesJson as unknown as HeroesBundle);

  it("finds Akai when activeLane is jungle (bypasses lane filter on search)", () => {
    const res = filterAndRankHeroes(heroes, (h) => h, "akai", {
      activeLane: "jungle",
    });
    const names = res.results.map((r) => r.item.name);
    expect(names).toContain("Akai");
    expect(res.hasCrossLaneMatches).toBe(true);
    expect(res.hasOnlyFuzzyMatches).toBe(false);
  });

  it("strictly filters by lane when search query is empty", () => {
    const res = filterAndRankHeroes(heroes, (h) => h, "", {
      activeLane: "gold",
    });
    expect(res.results.length).toBeGreaterThan(5);
    expect(res.results.length).toBeLessThan(heroes.length);
    expect(res.hasCrossLaneMatches).toBe(false);
  });

  it("supports typo-tolerant fuzzy matching & acronyms without gibberish hits", () => {
    const cases: Array<[string, string]> = [
      ["akay", "Akai"],
      ["balmnd", "Balmond"],
      ["valntina", "Valentina"],
      ["fany", "Fanny"],
      ["yss", "Yi Sun-shin"],
      ["xborg", "X.Borg"],
    ];
    for (const [query, expected] of cases) {
      const res = filterAndRankHeroes(heroes, (h) => h, query, {
        activeLane: "all",
      });
      expect(res.results.map((r) => r.item.name), `query=${query}`).toContain(expected);
    }

    const gibberish = filterAndRankHeroes(heroes, (h) => h, "zzzzqqqq", {
      activeLane: "all",
    });
    expect(gibberish.results).toHaveLength(0);
  });

  it("keeps explicit roleFilter active during search (Beatrix + Tank -> 0 matches)", () => {
    const res = filterAndRankHeroes(heroes, (h) => h, "Beatrix", {
      activeLane: "all",
      roleFilter: "Tank",
    });
    expect(res.results).toHaveLength(0);
  });
});
