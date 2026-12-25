import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error ESM build script has no bundled .d.ts declaration
import { scoreLaneGroup as rawScoreLaneGroup, heroSlug as scriptHeroSlug } from "../../scripts/generate-seo-llms.mjs";

const scoreLaneGroup = rawScoreLaneGroup as (
  rows: Array<{ heroId: number; winRate: number; pickRate: number; banRate: number }>,
) => Array<{ heroId: number; tier: string; metaScore: number; metaRank: number }>;
import heroesJson from "../../../data/web/heroes.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import { decodeTierSlice, resolveAppBasePath, scoreTierGroup } from "../data/loader";
import type { HeroesBundle, TierListsBundle } from "../data/types";
import { getMountRootPathname, heroSlug, parseLocationRoute } from "../state/router";

describe("Organic Search & Dual-Mount Routing Parity", () => {
  afterEach(() => {
    document.querySelectorAll('meta[name="app-base"]').forEach((el) => el.remove());
  });

  it("matches scoreLaneGroup() parity with loader.ts scoreTierGroup() within 0.01", () => {
    const heroes = heroesJson as unknown as HeroesBundle;
    const tierLists = tierListsJson as unknown as TierListsBundle;
    const gloryRows = decodeTierSlice(tierLists, "glory:1");
    const goldRows = gloryRows.filter((r) => heroes[String(r.hero_id)]?.lanes.includes("gold"));

    const tsScored = scoreTierGroup(goldRows);
    const mjsScored = scoreLaneGroup(
      goldRows.map((r) => ({
        heroId: r.hero_id,
        winRate: r.win_rate,
        pickRate: r.pick_rate,
        banRate: r.ban_rate,
      })),
    );

    expect(mjsScored).toHaveLength(tsScored.length);
    for (let i = 0; i < tsScored.length; i += 1) {
      expect(mjsScored[i].heroId).toBe(tsScored[i].hero_id);
      expect(mjsScored[i].tier).toBe(tsScored[i].tier);
      expect(Math.abs(mjsScored[i].metaScore - tsScored[i].meta_score)).toBeLessThanOrEqual(0.01);
      expect(mjsScored[i].metaRank).toBe(tsScored[i].meta_rank);
    }
  });

  it("produces collision-free kebab-case hero slugs matching between build script and SPA", () => {
    expect(heroSlug("Yi Sun-shin")).toBe("yi-sun-shin");
    expect(heroSlug("Popol and Kupa")).toBe("popol-and-kupa");
    expect(heroSlug("X.Borg")).toBe("x-borg");
    expect(scriptHeroSlug("Yi Sun-shin")).toBe("yi-sun-shin");

    const seen = new Set<string>();
    for (const h of Object.values(heroesJson as unknown as HeroesBundle)) {
      const s = heroSlug(h.name);
      expect(s.length).toBeGreaterThan(0);
      expect(seen.has(s)).toBe(false);
      seen.add(s);
    }
  });

  it("resolves app-base meta tag with ./ fallback", () => {
    expect(resolveAppBasePath()).toBe("./");
    const meta = document.createElement("meta");
    meta.name = "app-base";
    meta.content = "../../";
    document.head.appendChild(meta);
    expect(resolveAppBasePath()).toBe("../../");
  });

  it("parses clean path routes on both / and /MrOffscreenMVP/ mounts and legacy #/ hashes", () => {
    expect(getMountRootPathname("/MrOffscreenMVP/heroes/masha/")).toBe("/MrOffscreenMVP/");
    expect(getMountRootPathname("/tier-list/gold-lane/")).toBe("/");

    expect(parseLocationRoute("/MrOffscreenMVP/heroes/masha/")).toEqual({
      route: "heroes",
      heroSlug: "masha",
      lane: null,
      rank: null,
    });
    expect(parseLocationRoute("/MrOffscreenMVP/tier-list/gold-lane/")).toEqual({
      route: "tier-list",
      heroSlug: null,
      lane: "gold",
      rank: null,
    });
    expect(parseLocationRoute("/tier-list/epic/")).toEqual({
      route: "tier-list",
      heroSlug: null,
      lane: null,
      rank: "epic",
    });
    expect(parseLocationRoute("/MrOffscreenMVP/", "#/draft")).toEqual({
      route: "draft",
      heroSlug: null,
      lane: null,
      rank: null,
    });
  });
});
