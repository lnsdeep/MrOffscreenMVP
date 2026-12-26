import { describe, expect, it } from "vitest";
import heroBuildsJson from "../../../data/web/hero_builds.min.json";
import heroDetailsJson from "../../../data/web/hero_details.min.json";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import catalogJson from "../../../data/web/reference_catalog.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import type {
  BootBundle,
  HeroBuildsBundle,
  HeroDetailsBundle,
  HeroesBundle,
  ManifestData,
  MatricesBundle,
  ReferenceCatalogBundle,
  TierListsBundle,
} from "../data/types";
import { buildFightPlan, classifyMatchupLabel } from "../engine/fightPlan";

function loadBundle(): BootBundle {
  return {
    manifest: manifestJson as unknown as ManifestData,
    heroes: heroesJson as unknown as HeroesBundle,
    tierLists: tierListsJson as unknown as TierListsBundle,
    matrices: matricesJson as unknown as MatricesBundle,
  };
}

describe("fightPlan — per-ally Focus, Avoid & Counter-Item swaps", () => {
  const bundle = loadBundle();
  const builds = heroBuildsJson as unknown as HeroBuildsBundle;
  const catalog = catalogJson as unknown as ReferenceCatalogBundle;
  const details = heroDetailsJson as unknown as HeroDetailsBundle;

  const findId = (name: string): number => {
    const found = Object.values(bundle.heroes).find(
      (h) => h.name.toLowerCase() === name.toLowerCase(),
    );
    if (!found) throw new Error(`Hero not found: ${name}`);
    return found.id;
  };

  it("classifies matchup labels honestly without exaggerating flat matchups", () => {
    expect(classifyMatchupLabel(0.0445)).toBe("strong");
    expect(classifyMatchupLabel(0.008)).toBe("edge");
    expect(classifyMatchupLabel(0.0)).toBe("even");
    expect(classifyMatchupLabel(-0.005)).toBe("watch");
    expect(classifyMatchupLabel(-0.035)).toBe("threat");
  });

  it("builds a complete 5v5 Fight Plan with Valir focusing high-HP frontline and avoiding Rafaela/Pharsa", () => {
    const plan = buildFightPlan({
      bundle,
      allySlotIds: [
        findId("Terizla"),
        findId("Valir"),
        findId("Tigreal"),
        findId("Ling"),
        findId("Melissa"),
      ],
      allySlotLanes: ["exp", "mid", "roam", "jungle", "gold"],
      enemySlotIds: [
        findId("Fredrinn"),
        findId("Pharsa"),
        findId("Rafaela"),
        findId("Hylos"),
        findId("Layla"),
      ],
      enemySlotLanes: ["jungle", "mid", "roam", "exp", "gold"],
      rankTier: "glory",
      daysWindow: 7,
      heroBuilds: builds,
      refCatalog: catalog,
      heroDetails: details,
    });

    expect(plan.isComplete5v5).toBe(true);
    expect(plan.allyPlans).toHaveLength(5);

    const valirPlan = plan.allyPlans.find((p) => p.ally.name === "Valir")!;
    expect(valirPlan).toBeDefined();
    expect(valirPlan.focusTargets.length).toBeGreaterThanOrEqual(2);
    expect(valirPlan.focusTargets[0].enemy.name).toBe("Fredrinn");
    expect(valirPlan.focusTargets[0].observed).toBe(true);
    expect(valirPlan.focusTargets[0].label).toBe("strong");
    expect(valirPlan.focusTargets[0].fitTags.join(" ")).toMatch(/max-hp/i);

    const avoidNames = valirPlan.avoidTargets.map((t) => t.enemy.name);
    expect(avoidNames).toContain("Rafaela");
    // Focus and Avoid lists must stay strictly disjoint
    const focusNames = new Set(valirPlan.focusTargets.map((t) => t.enemy.name));
    for (const n of avoidNames) {
      expect(focusNames.has(n)).toBe(false);
    }

    // Valir gets mage-specific counter-item swap guidance (e.g. Glowing Wand / Wishing Lantern / Divine Glaive)
    expect(valirPlan.buildSwaps.length).toBeGreaterThan(0);

    // Hylos is a Guard/Initiator tank (not a healer) -> should NOT be falsely tagged anti-heal
    const hylosTarget = valirPlan.focusTargets.find((t) => t.enemy.name === "Hylos")!;
    expect(hylosTarget.fitTags.join(" ")).not.toMatch(/anti-heal/i);

    // Terizla (Fighter/Tank hybrid) gets tank counter items (not Demon Hunter Sword) and no false Max-HP shred tag
    const terizlaPlan = plan.allyPlans.find((p) => p.ally.name === "Terizla")!;
    expect(terizlaPlan.buildSwaps.map((s) => s.targetItem.name)).not.toContain("Demon Hunter Sword");
    expect(terizlaPlan.buildSwaps.map((s) => s.targetItem.name)).not.toContain("Sea Halberd");
    expect(terizlaPlan.focusTargets.map((t) => t.fitTags.join(" ")).join(" ")).not.toMatch(/max-hp/i);

    // Checklist tags explicit suggested buyers on Blue team
    const domIce = plan.checklist.find((it) => it.name === "Dominance Ice");
    expect(domIce).toBeDefined();
    expect(domIce!.suggestedBuyers.map((h) => h.name)).toContain("Tigreal");
  });

  it("handles empty/partial drafts gracefully without throwing", () => {
    const emptyPlan = buildFightPlan({
      bundle,
      allySlotIds: [null, null, null, null, null],
      allySlotLanes: [null, null, null, null, null],
      enemySlotIds: [null, null, null, null, null],
      enemySlotLanes: [null, null, null, null, null],
      rankTier: "glory",
      daysWindow: 7,
    });
    expect(emptyPlan.isComplete5v5).toBe(false);
    expect(emptyPlan.allyPlans).toEqual([]);
    expect(emptyPlan.checklist).toEqual([]);
  });
});
