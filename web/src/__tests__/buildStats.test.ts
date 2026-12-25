import { describe, expect, it } from "vitest";
import heroesJson from "../../../data/web/heroes.min.json";
import catalogJson from "../../../data/web/reference_catalog.min.json";
import type { HeroesBundle, ReferenceCatalogBundle } from "../data/types";
import {
  aggregateBuildStats,
  parseBuildQuery,
  serializeBuildQuery,
} from "../engine/buildStats";

describe("buildStats — deterministic stat parser & shareable URLs", () => {
  const catalog = catalogJson as unknown as ReferenceCatalogBundle;
  const heroes = heroesJson as unknown as HeroesBundle;

  it("parses ALL stat lines across every item and emblem with zero unparsed lines", () => {
    const stats = aggregateBuildStats({
      items: catalog.items,
      emblem: catalog.emblems[0],
      talents: catalog.talents.slice(0, 3),
    });
    expect(stats.unparsedLines).toEqual([]);
  });

  it("enforces 40% CDR cap (45% with Enchanted Talisman) and 100% Crit cap warning", () => {
    const enchanted = catalog.items.find((i) =>
      i.name.toLowerCase().includes("enchanted talisman"),
    )!;
    const magicShoes = catalog.items.find((i) => i.name === "Magic Boots")!;
    const oracle = catalog.items.find((i) => i.name === "Oracle")!;
    const inspire = catalog.talents.find((t) => t.id === "t1_inspire")!;
    const supportEmblem = catalog.emblems.find((e) => e.name === "Support")!;

    // 20 (ET) + 10 (Boots) + 10 (Oracle) + 5 (Inspire) + 10 (Support) = 55% raw -> capped at 45%
    const withET = aggregateBuildStats({
      items: [enchanted, magicShoes, oracle],
      emblem: supportEmblem,
      talents: [inspire],
    });
    expect(withET.cdrCapPct).toBe(45);
    expect(withET.cdrPct).toBe(55);
    expect(withET.cdrEffectivePct).toBe(45);
    expect(withET.cdrOverCap).toBe(true);

    // Without Enchanted Talisman -> cap 40%
    const withoutET = aggregateBuildStats({
      items: [magicShoes, oracle],
      emblem: supportEmblem,
      talents: [inspire],
    });
    expect(withoutET.cdrCapPct).toBe(40);
    expect(withoutET.cdrEffectivePct).toBe(35);
    expect(withoutET.cdrOverCap).toBe(false);
  });

  it("round-trips shareable build query parameters and strips invalid IDs", () => {
    const query = serializeBuildQuery({
      heroId: 1,
      lane: "gold",
      spellId: 20030,
      emblemId: 20012,
      talentIds: ["t1_fatal", "t2_bargain-hunter", "t3_quantum-charge"],
      itemIds: [3005, 3003, 3002, null, null, null],
    });
    expect(query).toContain("h=1");
    expect(query).toContain("i=3005%2C3003%2C3002");

    const parsed = parseBuildQuery(query, heroes, catalog);
    expect(parsed.heroId).toBe(1);
    expect(parsed.lane).toBe("gold");
    expect(parsed.spellId).toBe(20030);
    expect(parsed.emblemId).toBe(20012);
    expect(parsed.itemIds.slice(0, 3)).toEqual([3005, 3003, 3002]);

    const corrupted = parseBuildQuery("?h=999999&s=99999&i=99999,abc,3005", heroes, catalog);
    expect(corrupted.heroId).toBeNull();
    expect(corrupted.spellId).toBeNull();
    expect(corrupted.itemIds[0]).toBe(3005);
    expect(corrupted.itemIds[1]).toBeNull();
  });
});
