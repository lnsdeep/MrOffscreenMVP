import { describe, expect, it } from "vitest";
import llmsTxtRaw from "../../public/llms.txt?raw";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import type { HeroesBundle, ManifestData, TierListsBundle } from "../data/types";

const llmSplitFiles = import.meta.glob("../../public/llm/**/*.txt", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;

const SITE_LLM_PREFIX = "https://lnsdeep.github.io/MrOffscreenMVP/llm/";
const RANK_KEYS = ["epic", "legend", "mythic", "honor", "glory", "all"];

function relativeLlmPath(globKey: string): string {
  const idx = globKey.indexOf("/llm/");
  return idx >= 0 ? globKey.slice(idx + 5) : globKey;
}

describe("10/10 LLM Knowledge Ecosystem Quality & Statistical Sanity Gate (F18)", () => {
  const manifest = manifestJson as unknown as ManifestData;
  const heroes = heroesJson as unknown as HeroesBundle;
  const tierLists = tierListsJson as unknown as TierListsBundle;
  const allEntries = Object.entries(llmSplitFiles).map(([k, v]) => [relativeLlmPath(k), v] as const);
  const byRel = new Map<string, string>(allEntries);

  it("enforces statistically balanced ~50% pick-weighted win rates across all :7 rank slices", () => {
    const rateScale = tierLists.rate_scale || 10000;
    const pickScale = tierLists.pick_scale || 100000;

    for (const rk of RANK_KEYS) {
      const slice = tierLists.slices[`${rk}:7`];
      expect(slice, `missing slice ${rk}:7`).toBeDefined();
      let wrPickSum = 0;
      let pickSum = 0;
      for (let i = 0; i < slice.hero_id.length; i += 1) {
        const wr = slice.win_rate_i[i] / rateScale;
        const pr = slice.pick_rate_i[i] / pickScale;
        wrPickSum += wr * pr;
        pickSum += pr;
      }
      const pickWeightedWr = wrPickSum / pickSum;
      expect(pickWeightedWr, `${rk}:7 pick-weighted WR out of bounds`).toBeGreaterThanOrEqual(0.48);
      expect(pickWeightedWr, `${rk}:7 pick-weighted WR out of bounds`).toBeLessThanOrEqual(0.52);
    }
  });

  it("aligns llms.txt, meta-*.txt, meta-summary.txt, and faq.txt with glory:7, Past 7 days, and patch metadata", () => {
    const topGlory7Id = tierLists.slices["glory:7"].hero_id[0];
    const topGlory7Name = heroes[String(topGlory7Id)].name;
    expect(llmsTxtRaw).toContain(`| 1 | ${topGlory7Name} |`);
    expect(byRel.get("meta-glory.txt")).toContain(`| 1 | ${topGlory7Name} |`);
    expect(byRel.get("meta-summary.txt")).toContain(`| 1 | ${topGlory7Name} |`);
    expect(byRel.get("faq.txt")).toContain(`**${topGlory7Name}** ranks #1`);

    const patchTitle = manifest.model_metrics?.data_freshness?.latest_patch_title || "";
    const patchMatch = patchTitle.match(/\b(\d+\.\d+(?:\.\d+)?[a-z]?)\b/i);
    if (patchMatch) {
      const patchVer = patchMatch[1];
      for (const rel of ["meta-summary.txt", "meta-glory.txt", "faq.txt"]) {
        expect(byRel.get(rel), `${rel} missing patch ${patchVer}`).toContain(patchVer);
      }
      expect(llmsTxtRaw).toContain(patchVer);
    }

    for (const rk of RANK_KEYS) {
      const txt = byRel.get(`meta-${rk}.txt`) || "";
      expect(txt, `meta-${rk}.txt missing window disclosure`).toContain("Past 7 days");
      expect(txt, `meta-${rk}.txt should not claim 1-day slice`).not.toMatch(/past 1 day|\b1d\b/i);
    }

    expect(llmsTxtRaw).toContain("low-pick");
    expect(llmsTxtRaw).toContain("Official GMS");
    expect(llmsTxtRaw).toContain("Match Presence%");
    expect(llmsTxtRaw).toContain("Contest%");
  });

  it("passes zero-defect hygiene checks across llms.txt and every split llm/*.txt file", () => {
    const checks: Array<[string, RegExp]> = [
      ["double_cd", /\(CD:? CD:/i],
      ["double_active", /Active:\s*Active:/i],
      ["triple_space_cost", / {2,}(?:Mana|Energy) Cost:/i],
      ["double_space_prose", /[a-z]\.  [A-Z]/],
      ["html_tag", /<\/?(?:font|br|span|div|b|i|p|a)\b/i],
      ["stat_token", /<\d{4}>/],
      ["unresolved_item", /Item #\d+/],
      ["unresolved_spell", /Spell #\d+/],
      ["unresolved_emblem", /Emblem #\d+/],
      ["js_leak", /\b(?:undefined|NaN)\b|\[object Object\]/],
      ["raw_dict", /\{'[a-z_]+':/],
      ["typo_bv", /\bbv \d+ seconds?\b/i],
      ["rapid_boots_hyphen", /Rapid Boots- Conceal/],
      ["mojibake", /â€|Ã/],
    ];

    const filesToScan: Array<readonly [string, string]> = [["llms.txt", llmsTxtRaw], ...allEntries];
    for (const [rel, content] of filesToScan) {
      for (const [label, regex] of checks) {
        const m = content.match(regex);
        expect(m, `${rel} failed ${label}: ${m?.[0] ?? ""}`).toBeNull();
      }
    }
  });

  it("maintains strict link integrity, zero orphans, token-size budgets, and &l= Build Lab deep links", () => {
    const urlRe = new RegExp(`${SITE_LLM_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\s)\\]\`]+)`, "g");
    const referenced = new Set<string>();
    for (const doc of [llmsTxtRaw, byRel.get("builds-index.txt") || ""]) {
      for (const match of doc.matchAll(urlRe)) {
        const rel = match[1];
        referenced.add(rel);
        expect(byRel.has(rel), `Broken LLM link: llm/${rel}`).toBe(true);
      }
    }
    for (const [rel] of allEntries) {
      expect(referenced.has(rel), `Orphaned LLM file: llm/${rel}`).toBe(true);
    }

    // Token / byte budgets
    expect(llmsTxtRaw.length).toBeLessThan(10 * 1024);
    expect((byRel.get("meta-summary.txt") || "").length).toBeLessThan(25 * 1024);
    expect((byRel.get("equipment.txt") || "").length).toBeLessThan(38 * 1024);
    expect((byRel.get("builds-index.txt") || "").length).toBeLessThan(25 * 1024);
    for (const rk of RANK_KEYS) {
      expect((byRel.get(`meta-${rk}.txt`) || "").length).toBeLessThan(6 * 1024);
    }
    const heroEntries = allEntries.filter(([rel]) => rel.startsWith("heroes/"));
    expect(heroEntries.length).toBe(manifest.hero_count);
    for (const [rel, content] of heroEntries) {
      expect(content.length, `${rel} too large`).toBeLessThan(16 * 1024);
      const labLinks = content.match(/https:\/\/lnsdeep\.github\.io\/MrOffscreenMVP\/build\/\?[^\s|)]+/g) || [];
      expect(labLinks.length, `${rel} missing Build Lab links`).toBeGreaterThan(0);
      for (const url of labLinks) {
        expect(url, `${rel} Build Lab URL missing lane param l=: ${url}`).toMatch(/[?&]l=(?:exp|mid|roam|jungle|gold)\b/);
      }
    }
  });
});
