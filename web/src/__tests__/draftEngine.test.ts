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

interface GoldenPick {
  hero_id: number;
  hero_name: string;
  avg_counter_vs_enemies: number;
  avg_synergy_with_allies: number;
  draft_win_prob: number;
}

interface GoldenVector {
  id: string;
  rank_tier: string;
  days_window: number;
  ally_ids: number[];
  ally_lanes: string[] | null;
  enemy_ids: number[];
  enemy_lanes: string[] | null;
  banned_ids: number[];
  recommend_lane: string | null;
  python_unquantized: {
    ally_win_prob: number;
    enemy_win_prob: number;
    meta_edge: number;
    counter_edge: number;
    synergy_edge: number;
    comp_edge: number;
  };
  web_quantized: {
    ally_win_prob: number;
    meta_edge: number;
    counter_edge: number;
    synergy_edge: number;
    comp_edge: number;
  };
  warnings: {
    ally: string[];
    enemy: string[];
  };
  recommend_picks_top5: GoldenPick[] | null;
  recommend_picks_exp_top5?: GoldenPick[];
}

const GOLDEN_VECTORS: GoldenVector[] = [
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
    python_unquantized: {
      ally_win_prob: 0.5,
      enemy_win_prob: 0.5,
      meta_edge: 0,
      counter_edge: 0,
      synergy_edge: 0,
      comp_edge: 0,
    },
    web_quantized: {
      ally_win_prob: 0.5,
      meta_edge: 0,
      counter_edge: 0,
      synergy_edge: 0,
      comp_edge: 0,
    },
    warnings: { ally: [], enemy: [] },
    recommend_picks_top5: [
      {
        hero_id: 88,
        hero_name: "Masha",
        avg_counter_vs_enemies: 0,
        avg_synergy_with_allies: 0,
        draft_win_prob: 0.56339,
      },
      {
        hero_id: 45,
        hero_name: "Argus",
        avg_counter_vs_enemies: 0,
        avg_synergy_with_allies: 0,
        draft_win_prob: 0.55169,
      },
      {
        hero_id: 12,
        hero_name: "Bruno",
        avg_counter_vs_enemies: 0,
        avg_synergy_with_allies: 0,
        draft_win_prob: 0.5412,
      },
      {
        hero_id: 132,
        hero_name: "Marcel",
        avg_counter_vs_enemies: 0,
        avg_synergy_with_allies: 0,
        draft_win_prob: 0.54095,
      },
      {
        hero_id: 112,
        hero_name: "Floryn",
        avg_counter_vs_enemies: 0,
        avg_synergy_with_allies: 0,
        draft_win_prob: 0.53912,
      },
    ],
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
    python_unquantized: {
      ally_win_prob: 0.472995,
      enemy_win_prob: 0.527005,
      meta_edge: -0.0917,
      counter_edge: 0.0974,
      synergy_edge: -0.1138,
      comp_edge: 0,
    },
    web_quantized: {
      ally_win_prob: 0.472983,
      meta_edge: -0.0918,
      counter_edge: 0.0974,
      synergy_edge: -0.1137,
      comp_edge: 0,
    },
    warnings: { ally: [], enemy: [] },
    recommend_picks_top5: [
      {
        hero_id: 12,
        hero_name: "Bruno",
        avg_counter_vs_enemies: 0.01679,
        avg_synergy_with_allies: 0.01976,
        draft_win_prob: 0.57204,
      },
      {
        hero_id: 43,
        hero_name: "Irithel",
        avg_counter_vs_enemies: 0.01283,
        avg_synergy_with_allies: 0.01998,
        draft_win_prob: 0.55042,
      },
      {
        hero_id: 31,
        hero_name: "Moskov",
        avg_counter_vs_enemies: 0.01491,
        avg_synergy_with_allies: 0.02054,
        draft_win_prob: 0.5474,
      },
      {
        hero_id: 60,
        hero_name: "Hanabi",
        avg_counter_vs_enemies: 0.01576,
        avg_synergy_with_allies: 0.01255,
        draft_win_prob: 0.54119,
      },
      {
        hero_id: 130,
        hero_name: "Obsidia",
        avg_counter_vs_enemies: 0.00677,
        avg_synergy_with_allies: 0.01557,
        draft_win_prob: 0.53685,
      },
    ],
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
    python_unquantized: {
      ally_win_prob: 0.456506,
      enemy_win_prob: 0.543494,
      meta_edge: -0.3563,
      counter_edge: 0.0623,
      synergy_edge: 0.1196,
      comp_edge: 0,
    },
    web_quantized: {
      ally_win_prob: 0.456521,
      meta_edge: -0.3565,
      counter_edge: 0.0634,
      synergy_edge: 0.1187,
      comp_edge: 0,
    },
    warnings: { ally: [], enemy: [] },
    recommend_picks_top5: null,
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
    python_unquantized: {
      ally_win_prob: 0.387446,
      enemy_win_prob: 0.612554,
      meta_edge: -0.4035,
      counter_edge: 0.0519,
      synergy_edge: 0.0535,
      comp_edge: -0.16,
    },
    web_quantized: {
      ally_win_prob: 0.387372,
      meta_edge: -0.4037,
      counter_edge: 0.0526,
      synergy_edge: 0.0527,
      comp_edge: -0.16,
    },
    warnings: { ally: ["Double Jungle"], enemy: [] },
    recommend_picks_top5: null,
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
    python_unquantized: {
      ally_win_prob: 0.426031,
      enemy_win_prob: 0.573969,
      meta_edge: -0.4035,
      counter_edge: 0.0519,
      synergy_edge: 0.0535,
      comp_edge: 0,
    },
    web_quantized: {
      ally_win_prob: 0.425956,
      meta_edge: -0.4037,
      counter_edge: 0.0526,
      synergy_edge: 0.0527,
      comp_edge: 0,
    },
    warnings: { ally: [], enemy: [] },
    recommend_picks_top5: null,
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
    python_unquantized: {
      ally_win_prob: 0.589625,
      enemy_win_prob: 0.410375,
      meta_edge: 0.0718,
      counter_edge: 0.3946,
      synergy_edge: 0.056,
      comp_edge: -0.16,
    },
    web_quantized: {
      ally_win_prob: 0.589466,
      meta_edge: 0.0712,
      counter_edge: 0.3948,
      synergy_edge: 0.0558,
      comp_edge: -0.16,
    },
    warnings: {
      ally: [
        "Double Jungle",
        "No Tank/Support Frontline",
        "No Crowd Control (CC)",
        "Heavy Physical (No Magic)",
      ],
      enemy: ["Double Mid", "Heavy Magic (No Physical)"],
    },
    recommend_picks_top5: null,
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
    python_unquantized: {
      ally_win_prob: 0.531538,
      enemy_win_prob: 0.468462,
      meta_edge: -0.1033,
      counter_edge: 0.4911,
      synergy_edge: -0.1815,
      comp_edge: -0.08,
    },
    web_quantized: {
      ally_win_prob: 0.531515,
      meta_edge: -0.1029,
      counter_edge: 0.4906,
      synergy_edge: -0.1815,
      comp_edge: -0.08,
    },
    warnings: { ally: ["Heavy Physical (No Magic)"], enemy: [] },
    recommend_picks_top5: [
      {
        hero_id: 50,
        hero_name: "Zhask",
        avg_counter_vs_enemies: 0.00955,
        avg_synergy_with_allies: 0.02551,
        draft_win_prob: 0.67188,
      },
      {
        hero_id: 23,
        hero_name: "Gord",
        avg_counter_vs_enemies: 0.01798,
        avg_synergy_with_allies: 0.00644,
        draft_win_prob: 0.66092,
      },
      {
        hero_id: 25,
        hero_name: "Kagura",
        avg_counter_vs_enemies: -0.00272,
        avg_synergy_with_allies: 0.03672,
        draft_win_prob: 0.64464,
      },
      {
        hero_id: 46,
        hero_name: "Odette",
        avg_counter_vs_enemies: 0.0254,
        avg_synergy_with_allies: -0.00047,
        draft_win_prob: 0.64389,
      },
      {
        hero_id: 68,
        hero_name: "Lunox",
        avg_counter_vs_enemies: 0.00988,
        avg_synergy_with_allies: 0.01681,
        draft_win_prob: 0.64212,
      },
    ],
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
    python_unquantized: {
      ally_win_prob: 0.589369,
      enemy_win_prob: 0.410631,
      meta_edge: 0.4924,
      counter_edge: 0.096,
      synergy_edge: -0.187,
      comp_edge: -0.04,
    },
    web_quantized: {
      ally_win_prob: 0.58947,
      meta_edge: 0.493,
      counter_edge: 0.095,
      synergy_edge: -0.1862,
      comp_edge: -0.04,
    },
    warnings: { ally: [], enemy: [] },
    recommend_picks_top5: [
      {
        hero_id: 46,
        hero_name: "Odette",
        avg_counter_vs_enemies: 0.00976,
        avg_synergy_with_allies: 0.03727,
        draft_win_prob: 0.69362,
      },
      {
        hero_id: 57,
        hero_name: "Valir",
        avg_counter_vs_enemies: 0.01011,
        avg_synergy_with_allies: 0.01975,
        draft_win_prob: 0.68619,
      },
      {
        hero_id: 15,
        hero_name: "Eudora",
        avg_counter_vs_enemies: 0.01894,
        avg_synergy_with_allies: 0.01264,
        draft_win_prob: 0.68173,
      },
      {
        hero_id: 112,
        hero_name: "Floryn",
        avg_counter_vs_enemies: 0.00075,
        avg_synergy_with_allies: 0.02741,
        draft_win_prob: 0.68129,
      },
      {
        hero_id: 23,
        hero_name: "Gord",
        avg_counter_vs_enemies: 0.01761,
        avg_synergy_with_allies: 0.00773,
        draft_win_prob: 0.67917,
      },
    ],
    recommend_picks_exp_top5: [
      {
        hero_id: 77,
        hero_name: "Badang",
        avg_counter_vs_enemies: 0.01397,
        avg_synergy_with_allies: -0.00195,
        draft_win_prob: 0.66424,
      },
      {
        hero_id: 4,
        hero_name: "Alice",
        avg_counter_vs_enemies: 0.01771,
        avg_synergy_with_allies: -0.00965,
        draft_win_prob: 0.65935,
      },
      {
        hero_id: 108,
        hero_name: "Aulus",
        avg_counter_vs_enemies: 0.01153,
        avg_synergy_with_allies: -0.00526,
        draft_win_prob: 0.65723,
      },
      {
        hero_id: 28,
        hero_name: "Alpha",
        avg_counter_vs_enemies: 0.01889,
        avg_synergy_with_allies: -0.0113,
        draft_win_prob: 0.65588,
      },
      {
        hero_id: 80,
        hero_name: "Guinevere",
        avg_counter_vs_enemies: 0.00912,
        avg_synergy_with_allies: 0.00298,
        draft_win_prob: 0.65432,
      },
    ],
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
    const gloryMap1 = getTierLookupMap(bundle.tierLists, "glory:7");
    const gloryMap2 = getTierLookupMap(bundle.tierLists, "glory:7");
    expect(gloryMap1).toBe(gloryMap2);
    expect(gloryMap1.get(88)?.meta_score).toBe(97.46);

    const fallbackMap = getTierLookupMap(bundle.tierLists, "missing_rank:99");
    expect(fallbackMap.size).toBe(133);
    expect(fallbackMap.get(88)?.meta_score).toBe(97.46);
  });

  it.each(GOLDEN_VECTORS)(
    "matches Python DraftEngine golden vector $id within ±0.0005",
    (gv) => {
      const result = predictDraft(bundle, {
        allyIds: gv.ally_ids,
        enemyIds: gv.enemy_ids,
        rankTier: gv.rank_tier,
        daysWindow: gv.days_window,
        allyLanes: gv.ally_lanes,
        enemyLanes: gv.enemy_lanes,
      });

      expect(
        Math.abs(result.allyWinProb - gv.python_unquantized.ally_win_prob),
      ).toBeLessThanOrEqual(0.0005);
      expect(
        Math.abs(result.enemyWinProb - gv.python_unquantized.enemy_win_prob),
      ).toBeLessThanOrEqual(0.0005);
      expect(
        Math.abs(result.allyWinProb - gv.web_quantized.ally_win_prob),
      ).toBeLessThanOrEqual(0.00001);

      expect(result.metaEdge).toBeCloseTo(gv.web_quantized.meta_edge, 3);
      expect(result.counterEdge).toBeCloseTo(gv.web_quantized.counter_edge, 3);
      expect(result.synergyEdge).toBeCloseTo(gv.web_quantized.synergy_edge, 3);
      expect(result.compEdge).toBeCloseTo(gv.web_quantized.comp_edge, 4);

      expect(result.allyWarnings).toEqual(gv.warnings.ally);
      expect(result.enemyWarnings).toEqual(gv.warnings.enemy);

      if (gv.recommend_picks_top5) {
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
        expect(recs.map((r) => r.heroId)).toEqual(
          gv.recommend_picks_top5.map((p) => p.hero_id),
        );
        recs.forEach((rec, i) => {
          const expected = gv.recommend_picks_top5![i];
          expect(
            Math.abs(rec.draftWinProb - expected.draft_win_prob),
          ).toBeLessThanOrEqual(0.0005);
          expect(
            Math.abs(rec.avgCounterVsEnemies - expected.avg_counter_vs_enemies),
          ).toBeLessThanOrEqual(0.0005);
          expect(
            Math.abs(rec.avgSynergyWithAllies - expected.avg_synergy_with_allies),
          ).toBeLessThanOrEqual(0.0005);
        });
      }

      if (gv.recommend_picks_exp_top5) {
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
        expect(expRecs.map((r) => r.heroId)).toEqual(
          gv.recommend_picks_exp_top5.map((p) => p.hero_id),
        );
      }
    },
  );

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
