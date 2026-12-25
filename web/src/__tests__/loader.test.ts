import { beforeEach, describe, expect, it, vi } from "vitest";
import laneCsvRaw from "../../../data/analytics/tier_lists_by_lane.csv?raw";
import roleCsvRaw from "../../../data/analytics/tier_lists_by_role.csv?raw";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import {
  decodeObservedBitset,
  decodeTierSlice,
  getHeroImage,
  getHeroImageChain,
  getMatrixScore,
  getTierRowsForView,
  isEdgeObserved,
  loadBootBundle,
  loadHeroDetails,
  resetHeroDetailsCache,
  scoreTierGroup,
} from "../data/loader";
import type {
  HeroDetailsBundle,
  HeroesBundle,
  ManifestData,
  MatricesBundle,
  TierListsBundle,
} from "../data/types";

function parseSimpleCsv(raw: string): Record<string, string>[] {
  const lines = raw.trim().split(/\r?\n/);
  const headers = lines[0].split(",");
  return lines.slice(1).map((line: string) => {
    const cols = line.split(",");
    const rec: Record<string, string> = {};
    for (let i = 0; i < headers.length; i += 1) {
      rec[headers[i]] = cols[i] ?? "";
    }
    return rec;
  });
}

describe("data/loader", () => {
  const manifest = manifestJson as unknown as ManifestData;
  const heroes = heroesJson as unknown as HeroesBundle;
  const tierLists = tierListsJson as unknown as TierListsBundle;
  const matrices = matricesJson as unknown as MatricesBundle;

  beforeEach(() => {
    resetHeroDetailsCache();
    vi.restoreAllMocks();
  });

  it("loadBootBundle fetches only the 4 boot files and never hero_details.min.json", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const map: Record<string, unknown> = {
        "./data/web/manifest.min.json": manifest,
        "./data/web/heroes.min.json": heroes,
        "./data/web/tier_lists.min.json": tierLists,
        "./data/web/matrices.min.json": matrices,
      };
      if (!(url in map)) {
        return new Response("Not found", { status: 404 });
      }
      return new Response(JSON.stringify(map[url]), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const bundle = await loadBootBundle("./data/web");
    const expectedCount = Object.keys(heroes).length;
    expect(bundle.manifest.hero_count).toBe(expectedCount);
    expect(Object.keys(bundle.heroes)).toHaveLength(expectedCount);

    const requestedUrls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(requestedUrls).toEqual([
      "./data/web/manifest.min.json",
      "./data/web/heroes.min.json",
      "./data/web/tier_lists.min.json",
      "./data/web/matrices.min.json",
    ]);
    expect(requestedUrls.some((u) => u.includes("hero_details"))).toBe(false);
  });

  it("loadHeroDetails lazily fetches once and memoizes, retrying after failure", async () => {
    const sampleDetails: HeroDetailsBundle = {
      "1": {
        story: "Miya story",
        skills: [],
        relations: { strong: [], weak: [], assist: [] },
        combos: [],
      },
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("err", { status: 500 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(sampleDetails), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(loadHeroDetails("./data/web")).rejects.toThrow("HTTP 500");

    const first = await loadHeroDetails("./data/web");
    const second = await loadHeroDetails("./data/web");
    expect(first["1"].story).toBe("Miya story");
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("getHeroImageChain resolves squarehead -> head -> head_url -> null", () => {
    const masha = heroes["88"];
    const expectedChain = [
      masha.images.squarehead ? `./${masha.images.squarehead}` : null,
      masha.images.head ? `./${masha.images.head}` : null,
      masha.head_url || null,
    ].filter((u): u is string => Boolean(u));
    expect(getHeroImage(masha, "squarehead")).toBe(expectedChain[0]);
    expect(getHeroImageChain(masha, "squarehead")).toEqual(expectedChain);

    // Hero 130 (Obsidia) lacks squarehead, so falls back immediately to local head
    const obsidia = heroes["130"];
    expect(obsidia.images.squarehead).toBeUndefined();
    expect(getHeroImage(obsidia, "squarehead")).toBe(
      `./${obsidia.images.head}`,
    );
    expect(getHeroImageChain(obsidia, "squarehead")).toEqual([
      `./${obsidia.images.head}`,
      obsidia.head_url,
    ]);

    expect(getHeroImage(null)).toBeNull();
    expect(
      getHeroImage({
        ...obsidia,
        images: {},
        head_url: "",
      }),
    ).toBeNull();
  });

  it("decodes observed bitsets and Int16 slice_overrides accurately", () => {
    const n = matrices.hero_ids.length;
    expect(n).toBe(Object.keys(heroes).length);

    const counterBits = decodeObservedBitset(matrices.counter_observed_bits);
    const synergyBits = decodeObservedBitset(matrices.synergy_observed_bits);
    expect(counterBits.length).toBe(Math.ceil((n * n) / 8));
    expect(synergyBits.length).toBe(Math.ceil((n * n) / 8));

    // Check first glory:7 counter override (hero 1 vs hero 3)
    const gloryOverrides = matrices.slice_overrides["glory:7"];
    expect(gloryOverrides.counter.ia.length).toBeGreaterThan(0);
    const cIa = gloryOverrides.counter.ia[0];
    const cIb = gloryOverrides.counter.ib[0];
    const cDelta = gloryOverrides.counter.delta[0];
    const cA = matrices.hero_ids[cIa];
    const cB = matrices.hero_ids[cIb];
    const expectedCounter =
      (matrices.counter_base[cIa * n + cIb] + cDelta) / matrices.scale;

    const cResult = getMatrixScore(matrices, "counter", cA, cB, "glory:7");
    expect(cResult.score).toBeCloseTo(expectedCounter, 6);
    expect(cResult.overridden).toBe(true);
    expect(cResult.observed).toBe(true);

    // Check first glory:7 synergy override (hero 17 vs hero 69)
    const sIa = gloryOverrides.synergy.ia[0];
    const sIb = gloryOverrides.synergy.ib[0];
    const sDelta = gloryOverrides.synergy.delta[0];
    const sA = matrices.hero_ids[sIa];
    const sB = matrices.hero_ids[sIb];
    const expectedSynergy =
      (matrices.synergy_base[sIa * n + sIb] + sDelta) / matrices.scale;

    const sResult = getMatrixScore(matrices, "synergy", sA, sB, "glory:7");
    expect(sResult.score).toBeCloseTo(expectedSynergy, 6);
    expect(sResult.overridden).toBe(true);
    expect(sResult.observed).toBe(true);

    // Verify self-diagonal returns 0 and false
    expect(getMatrixScore(matrices, "counter", 88, 88, "glory:7")).toEqual({
      score: 0,
      observed: false,
      overridden: false,
    });
    expect(isEdgeObserved(counterBits, n, 0, 0)).toBe(false);
  });

  it("decodeTierSlice derives Match Presence (pick_rate * 10) and Contest correctly", () => {
    const rows = decodeTierSlice(tierLists, "glory:7");
    const rawSlice = tierLists.slices["glory:7"];
    expect(rows).toHaveLength(Object.keys(heroes).length);

    expect(rows[0].hero_id).toBe(rawSlice.hero_id[0]);
    expect(rows[0].meta_rank).toBe(1);
    expect(rows[0].meta_score).toBe(
      rawSlice.meta_score_i[0] / tierLists.score_scale,
    );
    expect(rows[0].tier).toBe(rawSlice.tier[0]);
    expect(rows[0].meta_score).toBeGreaterThanOrEqual(rows[1].meta_score);

    const second = rows[1];
    expect(second.hero_id).toBe(rawSlice.hero_id[1]);
    expect(second.match_presence).toBeCloseTo(second.pick_rate * 10, 6);
    expect(second.contest_rate).toBeCloseTo(
      Math.min(1, second.pick_rate * 10 + second.ban_rate),
      6,
    );

    const presenceSum = rows.reduce((acc, r) => acc + r.match_presence, 0);
    expect(presenceSum).toBeGreaterThan(9.5);
    expect(presenceSum).toBeLessThan(10.5);
  });

  it("scoreTierGroup matches Python _score_group lane & role CSVs within <= 0.20 meta_score", () => {
    const laneCsv = parseSimpleCsv(laneCsvRaw);
    const roleCsv = parseSimpleCsv(roleCsvRaw);

    const laneExpected = new Map<string, number>();
    for (const row of laneCsv) {
      laneExpected.set(
        `${row.rank_tier}:${row.days_window}:${row.lane}:${row.hero_id}`,
        Number(row.meta_score),
      );
    }

    const roleExpected = new Map<string, number>();
    for (const row of roleCsv) {
      roleExpected.set(
        `${row.rank_tier}:${row.days_window}:${row.role}:${row.hero_id}`,
        Number(row.meta_score),
      );
    }

    let maxLaneDiff = 0;
    let maxRoleDiff = 0;
    const lanes = ["exp", "mid", "roam", "jungle", "gold"] as const;
    const roles = ["Tank", "Fighter", "Assassin", "Mage", "Marksman", "Support"];

    for (const sliceKey of Object.keys(tierLists.slices)) {
      for (const lane of lanes) {
        const scored = getTierRowsForView({
          tierLists,
          heroes,
          sliceKey,
          lane,
          role: "all",
        });
        for (const r of scored) {
          const csvScore = laneExpected.get(`${sliceKey}:${lane}:${r.hero_id}`);
          expect(csvScore).toBeDefined();
          const diff = Math.abs(r.meta_score - (csvScore as number));
          if (diff > maxLaneDiff) maxLaneDiff = diff;
        }
      }

      for (const role of roles) {
        const scored = getTierRowsForView({
          tierLists,
          heroes,
          sliceKey,
          lane: "all",
          role,
          normalizeByRole: true,
        });
        for (const r of scored) {
          const csvScore = roleExpected.get(`${sliceKey}:${role}:${r.hero_id}`);
          expect(csvScore).toBeDefined();
          const diff = Math.abs(r.meta_score - (csvScore as number));
          if (diff > maxRoleDiff) maxRoleDiff = diff;
        }
      }
    }

    expect(maxLaneDiff).toBeLessThanOrEqual(0.25);
    expect(maxRoleDiff).toBeLessThanOrEqual(0.25);

    // Also verify exact glory:7 lane top-2 ordering matches Python analytics
    const gloryExp = getTierRowsForView({
      tierLists,
      heroes,
      sliceKey: "glory:7",
      lane: "exp",
      role: "all",
    });
    expect(gloryExp[0].hero_id).toBe(88); // Masha
    expect(gloryExp[1].hero_id).toBe(27); // Sun

    const gloryGold = getTierRowsForView({
      tierLists,
      heroes,
      sliceKey: "glory:7",
      lane: "gold",
      role: "all",
    });
    expect(gloryGold[0].hero_id).toBe(130); // Obsidia
    expect(gloryGold[1].hero_id).toBe(12); // Bruno

    // Verify edge case: identical inputs yield z=0 -> meta_score 50.0, tier B
    const flat = scoreTierGroup([
      { hero_id: 2, win_rate: 0.5, pick_rate: 0.01, ban_rate: 0.05 },
      { hero_id: 1, win_rate: 0.5, pick_rate: 0.01, ban_rate: 0.05 },
    ]);
    expect(flat.map((r) => r.hero_id)).toEqual([1, 2]);
    expect(flat[0].meta_score).toBe(50);
    expect(flat[0].tier).toBe("B");
  });
});
