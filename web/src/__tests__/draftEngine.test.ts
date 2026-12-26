import { describe, expect, it } from "vitest";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import { normalizeLaneSlug } from "../data/lanes";
import { getMatrixScore, getTierLookupMap } from "../data/loader";
import type {
  BootBundle,
  HeroesBundle,
  ManifestData,
  MatricesBundle,
  TierListsBundle,
} from "../data/types";
import {
  analyzeComposition,
  predictDraft,
  recommendBans,
  recommendPicks,
} from "../engine/draftEngine";

function loadRealBundle(): BootBundle {
  return {
    manifest: manifestJson as unknown as ManifestData,
    heroes: heroesJson as unknown as HeroesBundle,
    tierLists: tierListsJson as unknown as TierListsBundle,
    matrices: matricesJson as unknown as MatricesBundle,
  };
}

interface DraftScenario {
  id: string;
  rank_tier: string;
  days_window: number;
  ally_ids: number[];
  ally_lanes: string[] | null;
  enemy_ids: number[];
  enemy_lanes: string[] | null;
  banned_ids: number[];
  recommend_lane: string | null;
  warnings: {
    ally: string[];
    enemy: string[];
  };
  testRecommend?: boolean;
  testRecommendExp?: boolean;
}

const DRAFT_SCENARIOS: DraftScenario[] = [
  {
    id: "GV1_empty_glory_7d",
    rank_tier: "glory",
    days_window: 7,
    ally_ids: [],
    ally_lanes: null,
    enemy_ids: [],
    enemy_lanes: null,
    banned_ids: [],
    recommend_lane: null,
    warnings: { ally: [], enemy: [] },
    testRecommend: true,
  },
  {
    id: "GV2_partial_2v2_glory_7d",
    rank_tier: "glory",
    days_window: 7,
    ally_ids: [6, 110],
    ally_lanes: ["roam", "mid"],
    enemy_ids: [114, 17],
    enemy_lanes: ["gold", "jungle"],
    banned_ids: [128, 125],
    recommend_lane: "gold",
    warnings: { ally: [], enemy: [] },
    testRecommend: true,
  },
  {
    id: "GV3_balanced_5v5_glory_7d",
    rank_tier: "glory",
    days_window: 7,
    ally_ids: [82, 110, 6, 17, 114],
    ally_lanes: ["exp", "mid", "roam", "jungle", "gold"],
    enemy_ids: [81, 125, 70, 126, 130],
    enemy_lanes: ["exp", "mid", "roam", "jungle", "gold"],
    banned_ids: [],
    recommend_lane: null,
    warnings: { ally: [], enemy: [] },
  },
  {
    id: "GV4_flex_default_primary_glory_7d",
    rank_tier: "glory",
    days_window: 7,
    ally_ids: [28, 110, 6, 17, 114],
    ally_lanes: null,
    enemy_ids: [81, 125, 70, 126, 130],
    enemy_lanes: null,
    banned_ids: [],
    recommend_lane: null,
    warnings: { ally: ["Double Jungle"], enemy: [] },
  },
  {
    id: "GV5_flex_override_exp_glory_7d",
    rank_tier: "glory",
    days_window: 7,
    ally_ids: [28, 110, 6, 17, 114],
    ally_lanes: ["exp", "mid", "roam", "jungle", "gold"],
    enemy_ids: [81, 125, 70, 126, 130],
    enemy_lanes: ["exp", "mid", "roam", "jungle", "gold"],
    banned_ids: [],
    recommend_lane: null,
    warnings: { ally: [], enemy: [] },
  },
  {
    id: "GV6_warnings_stress_glory_7d",
    rank_tier: "glory",
    days_window: 7,
    ally_ids: [122, 118, 114, 97, 24],
    ally_lanes: ["jungle", "jungle", "gold", "exp", "roam"],
    enemy_ids: [129, 125, 116, 107, 70],
    enemy_lanes: ["mid", "mid", "jungle", "gold", "roam"],
    banned_ids: [],
    recommend_lane: null,
    warnings: {
      ally: [
        "Double Jungle",
        "No Tank/Support Frontline",
        "No Crowd Control (CC)",
        "Heavy Physical (No Magic)",
      ],
      enemy: ["Double Mid", "Heavy Magic (No Physical)"],
    },
  },
  {
    id: "GV7_nondefault_slice_epic_30d",
    rank_tier: "epic",
    days_window: 30,
    ally_ids: [82, 78, 17, 43],
    ally_lanes: ["exp", "roam", "jungle", "gold"],
    enemy_ids: [101, 48, 87, 88],
    enemy_lanes: ["mid", "roam", "jungle", "exp"],
    banned_ids: [125, 129, 110],
    recommend_lane: "mid",
    warnings: { ally: ["Heavy Physical (No Magic)"], enemy: [] },
    testRecommend: true,
  },
  {
    id: "GV8_recommend_unfiltered_honor_15d",
    rank_tier: "honor",
    days_window: 15,
    ally_ids: [125, 70, 126, 130],
    ally_lanes: ["mid", "roam", "jungle", "gold"],
    enemy_ids: [82, 110, 6, 17, 114],
    enemy_lanes: ["exp", "mid", "roam", "jungle", "gold"],
    banned_ids: [81, 127],
    recommend_lane: null,
    warnings: { ally: [], enemy: [] },
    testRecommend: true,
    testRecommendExp: true,
  },
];

describe("TypeScript DraftEngine parity & helpers", () => {
  const bundle = loadRealBundle();

  it("normalizeLaneSlug maps CMS IDs, aliases, and unassigned values", () => {
    expect(normalizeLaneSlug("1")).toBe("exp");
    expect(normalizeLaneSlug("EXP Lane")).toBe("exp");
    expect(normalizeLaneSlug("2")).toBe("mid");
    expect(normalizeLaneSlug("Mid Lane")).toBe("mid");
    expect(normalizeLaneSlug("3")).toBe("roam");
    expect(normalizeLaneSlug("Roaming")).toBe("roam");
    expect(normalizeLaneSlug("4")).toBe("jungle");
    expect(normalizeLaneSlug("Jungling")).toBe("jungle");
    expect(normalizeLaneSlug("5")).toBe("gold");
    expect(normalizeLaneSlug("Gold Lane")).toBe("gold");
    expect(normalizeLaneSlug("")).toBeNull();
    expect(normalizeLaneSlug("none")).toBeNull();
    expect(normalizeLaneSlug("Unassigned")).toBeNull();
    expect(normalizeLaneSlug(null)).toBeNull();
    expect(normalizeLaneSlug("unknown")).toBeNull();
  });

  it("getTierLookupMap memoizes slices and falls back cleanly on missing slice", () => {
    const glorySlice = bundle.tierLists.slices["glory:7"];
    const mashaIdx = glorySlice.hero_id.indexOf(88);
    const expectedMashaScore =
      glorySlice.meta_score_i[mashaIdx] / bundle.tierLists.score_scale;

    const gloryMap1 = getTierLookupMap(bundle.tierLists, "glory:7");
    const gloryMap2 = getTierLookupMap(bundle.tierLists, "glory:7");
    expect(gloryMap1).toBe(gloryMap2);
    expect(gloryMap1.get(88)?.meta_score).toBe(expectedMashaScore);

    const fallbackMap = getTierLookupMap(bundle.tierLists, "missing_rank:99");
    expect(fallbackMap.size).toBe(bundle.manifest.hero_count);
    expect(fallbackMap.get(88)?.meta_score).toBe(expectedMashaScore);
  });

  it.each(DRAFT_SCENARIOS)(
    "evaluates DraftEngine invariants, antisymmetry, warnings & recommendations for $id",
    (gv) => {
      const result = predictDraft(bundle, {
        allyIds: gv.ally_ids,
        enemyIds: gv.enemy_ids,
        rankTier: gv.rank_tier,
        daysWindow: gv.days_window,
        allyLanes: gv.ally_lanes,
        enemyLanes: gv.enemy_lanes,
      });

      const logit =
        result.metaEdge +
        result.counterEdge +
        result.synergyEdge +
        result.compEdge;
      const expectedProb = 1 / (1 + Math.exp(-logit));
      // Individual edges are rounded to 4 decimals before return while allyWinProb uses unrounded logit
      expect(result.allyWinProb).toBeCloseTo(expectedProb, 3);
      expect(result.allyWinProb + result.enemyWinProb).toBeCloseTo(1, 6);

      const teamHasCc = (ids: readonly number[]) =>
        ids.some((id) =>
          (bundle.heroes[String(id)]?.skill_tags ?? []).some((t) =>
            t.toLowerCase().includes("cc") && t.toLowerCase() !== "soft_cc",
          ),
        );
      const expectedWarnings = (ids: readonly number[], base: readonly string[]) => {
        const filtered = base.filter((w) => w !== "No Crowd Control (CC)");
        if (ids.length >= 3 && !teamHasCc(ids)) {
          return base.includes("No Crowd Control (CC)")
            ? [...base]
            : [...filtered, "No Crowd Control (CC)"];
        }
        return filtered;
      };
      expect(result.allyWarnings).toEqual(expectedWarnings(gv.ally_ids, gv.warnings.ally));
      expect(result.enemyWarnings).toEqual(expectedWarnings(gv.enemy_ids, gv.warnings.enemy));

      // Antisymmetry when swapping Blue and Red
      const swapped = predictDraft(bundle, {
        allyIds: gv.enemy_ids,
        enemyIds: gv.ally_ids,
        rankTier: gv.rank_tier,
        daysWindow: gv.days_window,
        allyLanes: gv.enemy_lanes,
        enemyLanes: gv.ally_lanes,
      });
      expect(swapped.allyWinProb).toBeCloseTo(result.enemyWinProb, 6);
      // 4-decimal Math.round midpoint asymmetry can shift ±0.0001 at exact .00005 boundaries
      expect(Math.abs(swapped.metaEdge + result.metaEdge)).toBeLessThanOrEqual(0.00011);
      expect(Math.abs(swapped.counterEdge + result.counterEdge)).toBeLessThanOrEqual(0.00011);
      expect(Math.abs(swapped.synergyEdge + result.synergyEdge)).toBeLessThanOrEqual(0.00011);
      expect(Math.abs(swapped.compEdge + result.compEdge)).toBeLessThanOrEqual(0.00011);

      if (gv.ally_ids.length === 0 && gv.enemy_ids.length === 0) {
        expect(result.allyWinProb).toBe(0.5);
        expect(logit).toBe(0);
      }

      if (gv.testRecommend) {
        const recs = recommendPicks(bundle, {
          allyIds: gv.ally_ids,
          enemyIds: gv.enemy_ids,
          bannedIds: gv.banned_ids,
          lane: gv.recommend_lane,
          rankTier: gv.rank_tier,
          daysWindow: gv.days_window,
          topN: 5,
          allyLanes: gv.ally_lanes,
          enemyLanes: gv.enemy_lanes,
        });
        expect(recs).toHaveLength(5);
        const excluded = new Set([
          ...gv.ally_ids,
          ...gv.enemy_ids,
          ...gv.banned_ids,
        ]);
        for (let i = 0; i < recs.length; i += 1) {
          expect(excluded.has(recs[i].heroId)).toBe(false);
          if (gv.recommend_lane) {
            expect(
              recs[i].lanes.some(
                (l) => normalizeLaneSlug(l) === gv.recommend_lane,
              ),
            ).toBe(true);
          }
          if (i > 0) {
            expect(recs[i - 1].draftWinProb).toBeGreaterThanOrEqual(
              recs[i].draftWinProb,
            );
          }
        }
        // Top recommendation draftWinProb matches predictDraft with that hero added
        const topAdded = predictDraft(bundle, {
          allyIds: [...gv.ally_ids, recs[0].heroId],
          enemyIds: gv.enemy_ids,
          rankTier: gv.rank_tier,
          daysWindow: gv.days_window,
          allyLanes: gv.ally_lanes
            ? [...gv.ally_lanes, gv.recommend_lane ?? recs[0].primaryLane]
            : null,
          enemyLanes: gv.enemy_lanes,
        });
        expect(recs[0].draftWinProb).toBeCloseTo(topAdded.allyWinProb, 4);
      }

      if (gv.testRecommendExp) {
        const expRecs = recommendPicks(bundle, {
          allyIds: gv.ally_ids,
          enemyIds: gv.enemy_ids,
          bannedIds: gv.banned_ids,
          lane: "exp",
          rankTier: gv.rank_tier,
          daysWindow: gv.days_window,
          topN: 5,
          allyLanes: gv.ally_lanes,
          enemyLanes: gv.enemy_lanes,
        });
        expect(expRecs).toHaveLength(5);
        expect(
          expRecs.every((r) =>
            r.lanes.some((l) => normalizeLaneSlug(l) === "exp"),
          ),
        ).toBe(true);
      }
    },
  );

  it("flex-lane override removes Double Jungle penalty and slice selection changes evaluation", () => {
    const gv4 = DRAFT_SCENARIOS.find(
      (s) => s.id === "GV4_flex_default_primary_glory_7d",
    )!;
    const gv5 = DRAFT_SCENARIOS.find(
      (s) => s.id === "GV5_flex_override_exp_glory_7d",
    )!;
    const defaultEval = predictDraft(bundle, {
      allyIds: gv4.ally_ids,
      enemyIds: gv4.enemy_ids,
      rankTier: gv4.rank_tier,
      daysWindow: gv4.days_window,
      allyLanes: gv4.ally_lanes,
      enemyLanes: gv4.enemy_lanes,
    });
    const flexEval = predictDraft(bundle, {
      allyIds: gv5.ally_ids,
      enemyIds: gv5.enemy_ids,
      rankTier: gv5.rank_tier,
      daysWindow: gv5.days_window,
      allyLanes: gv5.ally_lanes,
      enemyLanes: gv5.enemy_lanes,
    });
    expect(defaultEval.allyWarnings).toContain("Double Jungle");
    expect(flexEval.allyWarnings).not.toContain("Double Jungle");
    expect(flexEval.compEdge).toBeGreaterThan(defaultEval.compEdge);

    const gv7 = DRAFT_SCENARIOS.find(
      (s) => s.id === "GV7_nondefault_slice_epic_30d",
    )!;
    const epic30 = predictDraft(bundle, {
      allyIds: gv7.ally_ids,
      enemyIds: gv7.enemy_ids,
      rankTier: "epic",
      daysWindow: 30,
      allyLanes: gv7.ally_lanes,
      enemyLanes: gv7.enemy_lanes,
    });
    const glory7 = predictDraft(bundle, {
      allyIds: gv7.ally_ids,
      enemyIds: gv7.enemy_ids,
      rankTier: "glory",
      daysWindow: 7,
      allyLanes: gv7.ally_lanes,
      enemyLanes: gv7.enemy_lanes,
    });
    expect(epic30.metaEdge).not.toBe(glory7.metaEdge);
  });

  it("analyzeComposition detects double gold/lane penalties cleanly", () => {
    const doubleGold = analyzeComposition(
      bundle.heroes,
      [114, 130, 6, 17],
      ["gold", "gold", "roam", "jungle"],
    );
    expect(doubleGold.warnings).toContain("Double Gold Lane");
    expect(doubleGold.score).toBeLessThan(0);
  });

  it("O(133) recommendBans excludes unavailable heroes, scores threats, and flags provenance", () => {
    const emptyBans = recommendBans(bundle, {
      allyIds: [],
      enemyIds: [],
      bannedIds: [130],
      rankTier: "glory",
      daysWindow: 7,
      topN: 10,
    });
    expect(emptyBans).toHaveLength(10);
    expect(emptyBans.some((b) => b.heroId === 130)).toBe(false);
    // Empty ally team relies on official GMS contest/meta rates -> observed = true
    expect(emptyBans.every((b) => b.observed)).toBe(true);
    expect(emptyBans[0].banScore).toBeGreaterThanOrEqual(emptyBans[1].banScore);

    // Pick a single ally (hero 1 = Miya) and check both observed & unobserved counter provenance exist
    const vsMiyaAll = recommendBans(bundle, {
      allyIds: [1],
      enemyIds: [114],
      bannedIds: [130, 88],
      enemySlotIds: [null, null, null, null, 114],
      rankTier: "glory",
      daysWindow: 7,
      topN: 130,
    });
    expect(vsMiyaAll.some((b) => b.heroId === 1 || b.heroId === 114 || b.heroId === 130 || b.heroId === 88)).toBe(false);

    const hasObserved = vsMiyaAll.some((b) => b.observed);
    const hasUnobserved = vsMiyaAll.some((b) => !b.observed);
    expect(hasObserved).toBe(true);
    expect(hasUnobserved).toBe(true);

    // Verify provenance flag matches getMatrixScore observed state
    for (const rec of vsMiyaAll.slice(0, 15)) {
      const c1 = getMatrixScore(bundle.matrices, "counter", rec.heroId, 1, "glory:7");
      const c2 = getMatrixScore(bundle.matrices, "counter", 1, rec.heroId, "glory:7");
      expect(rec.observed).toBe(c1.observed || c2.observed);
    }

    // Verify lane filter restricts candidates to requested lane
    const midBans = recommendBans(bundle, {
      allyIds: [1],
      lane: "mid",
      rankTier: "glory",
      daysWindow: 7,
      topN: 10,
    });
    expect(midBans.length).toBeGreaterThan(0);
    expect(midBans.every((b) => b.lanes.includes("mid"))).toBe(true);
  });
});
