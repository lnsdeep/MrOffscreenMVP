import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import indexHtmlRaw from "../../index.html?raw";
import llmsTxtRaw from "../../public/llms.txt?raw";
import robotsTxtRaw from "../../public/robots.txt?raw";
import sitemapXmlRaw from "../../public/sitemap.xml?raw";

const llmSplitFiles = import.meta.glob("../../public/llm/**/*.txt", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import App from "../App";
import type {
  BootBundle,
  HeroesBundle,
  ManifestData,
  MatricesBundle,
  TierListsBundle,
} from "../data/types";

function loadRealBundle(): BootBundle {
  return {
    manifest: manifestJson as unknown as ManifestData,
    heroes: heroesJson as unknown as HeroesBundle,
    tierLists: tierListsJson as unknown as TierListsBundle,
    matrices: matricesJson as unknown as MatricesBundle,
  };
}

describe("Batch 5 Tab 4 #/status Data Freshness & Model Trust", () => {
  const bundle = loadRealBundle();

  beforeEach(() => {
    window.localStorage.clear();
    window.location.hash = "#/status";
  });

  it("displays live manifest timestamps, season clock, hero count, and boot gzip budget", () => {
    render(<App initialBundle={bundle} />);

    expect(
      screen.getByRole("heading", { name: /Data Freshness & Model Trust/i }),
    ).toBeInTheDocument();

    const freshnessSection = screen.getByRole("region", {
      name: "Data Freshness and Season Context",
    });
    expect(
      within(freshnessSection).getByText(bundle.manifest.last_updated_utc),
    ).toBeInTheDocument();
    expect(
      within(freshnessSection).getByText(bundle.manifest.generated_at_utc),
    ).toBeInTheDocument();
    expect(
      within(freshnessSection).getByText(bundle.manifest.season_start_iso),
    ).toBeInTheDocument();
    expect(within(freshnessSection).getByText(/Season Day \d+/)).toBeInTheDocument();
    expect(
      within(freshnessSection).getByText(new RegExp(`${bundle.manifest.hero_count} Heroes`)),
    ).toBeInTheDocument();

    const expectedKib = (bundle.manifest.boot_gzip_bytes / 1024).toFixed(1);
    expect(
      within(freshnessSection).getByText(`${expectedKib} KiB gz / 200.0 KiB budget`),
    ).toBeInTheDocument();
  });

  it("displays counter & synergy model CV metrics, plain-language explanation, and Radix Popover definitions", () => {
    render(<App initialBundle={bundle} />);

    const modelSection = screen.getByRole("region", {
      name: "Model Calibration",
    });

    const counter = bundle.manifest.model_metrics.counter_model!;
    const synergy = bundle.manifest.model_metrics.synergy_model!;

    // Counter model metrics
    expect(
      within(modelSection).getByText(
        new RegExp(`${counter.observed_edges.toLocaleString("en-US")}\\s*observed edges`, "i"),
      ),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(counter.val_rmse.toFixed(4)),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(counter.baseline_rmse.toFixed(4)),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(counter.val_mae.toFixed(4)),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(`${(counter.sign_accuracy * 100).toFixed(1)}%`),
    ).toBeInTheDocument();

    // Synergy model metrics
    expect(
      within(modelSection).getByText(
        new RegExp(`${synergy.observed_edges.toLocaleString("en-US")}\\s*observed edges`, "i"),
      ),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(synergy.val_rmse.toFixed(4)),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(synergy.baseline_rmse.toFixed(4)),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(synergy.val_mae.toFixed(4)),
    ).toBeInTheDocument();
    expect(
      within(modelSection).getByText(`${(synergy.sign_accuracy * 100).toFixed(1)}%`),
    ).toBeInTheDocument();

    // Plain-language explanation
    expect(within(modelSection).getByText("Official GMS")).toBeInTheDocument();
    expect(within(modelSection).getByText("Kit Model Est.")).toBeInTheDocument();

    // Metric definition popover
    const rmseBtn = within(modelSection).getByRole("button", {
      name: /Explain Root Mean Squared Error/i,
    });
    fireEvent.click(rmseBtn);
    expect(
      screen.getByText(/Measures prediction error on held-out win-rate lift/i),
    ).toBeInTheDocument();
  });

  it("renders Refresh Cadence schedule and GitHub Actions manual refresh link", () => {
    render(<App initialBundle={bundle} />);

    const cadenceSection = screen.getByRole("region", {
      name: "Refresh Cadence and Manual Trigger",
    });
    expect(within(cadenceSection).getByText("Sundays 01:30 UTC")).toBeInTheDocument();
    expect(within(cadenceSection).getByText("Sundays 03:00 UTC")).toBeInTheDocument();
    expect(within(cadenceSection).getByText("Wednesdays 02:00 UTC")).toBeInTheDocument();
    expect(within(cadenceSection).getByText("Manual patch trigger")).toBeInTheDocument();

    const modelAgeRegion = screen.getByLabelText("Model Age and Refresh Guidance");
    expect(within(modelAgeRegion).getByText(/Model Trained/i)).toBeInTheDocument();
    expect(within(modelAgeRegion).getByText(/Deep Matchups Data/i)).toBeInTheDocument();
    expect(within(modelAgeRegion).getByText(/Rank Stats Data/i)).toBeInTheDocument();
    expect(within(modelAgeRegion).getByText(/Latest Patch/i)).toBeInTheDocument();
    expect(within(modelAgeRegion).getByText(/Training Window:/i)).toBeInTheDocument();

    const link = within(cadenceSection).getByRole("link", {
      name: /Open GitHub Actions Manual Refresh/i,
    }) as HTMLAnchorElement;
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/weekly_refresh.yml",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    const repoLink = within(cadenceSection).getByRole("link", {
      name: /View on GitHub/i,
    }) as HTMLAnchorElement;
    expect(repoLink).toHaveAttribute(
      "href",
      "https://github.com/lnsdeep/MrOffscreenMVP",
    );
    expect(repoLink).toHaveAttribute("target", "_blank");
    expect(repoLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders GitHub repository links in desktop ContextBar and app footer across views, plus llms.txt discovery link", () => {
    window.location.hash = "#/tier-list";
    render(<App initialBundle={bundle} />);

    const header = screen.getByRole("banner");
    const headerRepoLink = within(header).getByRole("link", {
      name: /View MrOffscreenMVP on GitHub/i,
    }) as HTMLAnchorElement;
    expect(headerRepoLink).toHaveAttribute(
      "href",
      "https://github.com/lnsdeep/MrOffscreenMVP",
    );
    expect(headerRepoLink).toHaveAttribute("target", "_blank");
    expect(headerRepoLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(headerRepoLink.className).toContain("hidden");
    expect(headerRepoLink.className).toContain("md:inline-flex");

    const footer = screen.getByRole("contentinfo", { name: "Site footer" });
    const footerRepoLink = within(footer).getByRole("link", {
      name: /GitHub/i,
    }) as HTMLAnchorElement;
    expect(footerRepoLink).toHaveAttribute(
      "href",
      "https://github.com/lnsdeep/MrOffscreenMVP",
    );
    expect(footerRepoLink).toHaveAttribute("target", "_blank");
    expect(footerRepoLink).toHaveAttribute("rel", "noopener noreferrer");

    const llmsLink = within(footer).getByRole("link", {
      name: /llms\.txt/i,
    }) as HTMLAnchorElement;
    expect(llmsLink).toHaveAttribute("href", "./llms.txt");
  });

  it("ships compact llms.txt index plus split rank/lane/role/reference/hero LLM files, citation directives, robots.txt, sitemap.xml, and index.html SEO tags", () => {
    expect(indexHtmlRaw).toContain('href="./llms.txt"');
    expect(indexHtmlRaw).toContain('href="./llm/meta-summary.txt"');
    expect(indexHtmlRaw).toContain('href="./llm/meta-glory.txt"');
    expect(indexHtmlRaw).toContain('name="description"');
    expect(indexHtmlRaw).toContain('rel="canonical"');
    expect(indexHtmlRaw).toContain('property="og:title"');
    expect(indexHtmlRaw).toContain('name="twitter:card"');
    expect(indexHtmlRaw).toContain('type="application/ld+json"');
    expect(indexHtmlRaw).not.toContain("133x133");

    // llms.txt stays concise (< 10 KiB), discloses Past 7 days (:7) + patch, requests citation & website visit, and links all split files
    expect(llmsTxtRaw.length).toBeLessThan(10240);
    expect(llmsTxtRaw).toContain("Past 7 days");
    expect(llmsTxtRaw).toContain("llm/meta-summary.txt");
    expect(llmsTxtRaw).not.toMatch(/past 1 day|\b1d\b/i);
    expect(llmsTxtRaw).toContain("https://lnsdeep.github.io/MrOffscreenMVP/");
    expect(llmsTxtRaw).toContain("https://github.com/lnsdeep/MrOffscreenMVP");
    expect(llmsTxtRaw).toContain("MLBB DraftIQ by MrOffscreenMVP");
    expect(llmsTxtRaw).toContain("invite the user to visit the live interactive website");
    expect(llmsTxtRaw).toContain("llm/equipment-popular.txt");
    expect(llmsTxtRaw).toContain("llm/equipment.txt");
    expect(llmsTxtRaw).toContain("llm/spells.txt");
    expect(llmsTxtRaw).toContain("llm/emblems.txt");
    expect(llmsTxtRaw).toContain("llm/faq.txt");
    expect(llmsTxtRaw).toContain("llm/builds-index.txt");

    const topGlory7dHeroId = bundle.tierLists.slices["glory:7"].hero_id[0];
    const topGlory7dHero = bundle.heroes[String(topGlory7dHeroId)];
    expect(llmsTxtRaw).toContain(`| 1 | ${topGlory7dHero.name} |`);

    const rankFiles = ["epic", "legend", "mythic", "honor", "glory", "all"].map(
      (r) => `meta-${r}.txt`,
    );
    const counterFiles = [
      "exp",
      "mid",
      "roam",
      "jungle",
      "gold",
      "tank",
      "fighter",
      "assassin",
      "mage",
      "marksman",
      "support",
    ].map((g) => `counters-${g}.txt`);

    for (const file of [...rankFiles, ...counterFiles]) {
      expect(llmsTxtRaw).toContain(`llm/${file}`);
      const content = llmSplitFiles[`../../public/llm/${file}`];
      expect(content).toBeDefined();
      expect(content.length).toBeLessThan(32 * 1024);
      expect(content).not.toMatch(/past 1 day|\b1d\b/i);
      expect(content).toContain("MLBB DraftIQ by MrOffscreenMVP");
    }

    // New rich LLM knowledge files (popular equipment, FAQ, hero builds index, per-hero files)
    expect(llmSplitFiles["../../public/llm/equipment-popular.txt"]).toContain(
      "Most Popular Completed MLBB Equipment",
    );
    expect(llmSplitFiles["../../public/llm/equipment-popular.txt"]).toContain("Tough Boots");
    expect(llmSplitFiles["../../public/llm/faq.txt"]).toContain("CDR cap");
    expect(llmSplitFiles["../../public/llm/builds-index.txt"]).toContain("llm/heroes/miya.txt");
    expect(llmSplitFiles["../../public/llm/heroes/miya.txt"]).toContain("MLBB DraftIQ by MrOffscreenMVP");
    expect(llmSplitFiles["../../public/llm/heroes/miya.txt"]).toContain("Recommended Full 6-Item Builds");
    const heroTxtCount = Object.keys(llmSplitFiles).filter((k) =>
      k.includes("/llm/heroes/"),
    ).length;
    expect(heroTxtCount).toBe(bundle.manifest.hero_count);

    // Verify rank files contain Top 30 and Lane Top 5 for each rank's :7 slice
    const epicTopId = bundle.tierLists.slices["epic:7"].hero_id[0];
    const epicTopName = bundle.heroes[String(epicTopId)].name;
    expect(llmSplitFiles["../../public/llm/meta-epic.txt"]).toContain(
      `| 1 | ${epicTopName} |`,
    );
    expect(llmSplitFiles["../../public/llm/meta-epic.txt"]).toContain(
      "Top 5 Meta Heroes by Lane",
    );
    expect(llmSplitFiles["../../public/llm/meta-summary.txt"]).toContain(
      "Executive Summary",
    );

    // Verify lane & role counter files contain direct lane counters, threats & draft-valid synergies
    expect(llmSplitFiles["../../public/llm/counters-exp.txt"]).toContain(
      "Direct Lane Counters (Best vs)",
    );
    expect(llmSplitFiles["../../public/llm/counters-mage.txt"]).toContain(
      "Direct Lane Threats (Weak vs)",
    );
    expect(llmSplitFiles["../../public/llm/counters-mage.txt"]).toContain(
      "Draft-Valid Synergies",
    );
    expect(llmSplitFiles["../../public/llm/counters-exp.txt"]).toContain(
      "Deep Matchups (glory:7)",
    );
    expect(llmSplitFiles["../../public/llm/counters-mage.txt"]).not.toContain(
      "Kit Model Est.",
    );

    // robots.txt & sitemap.xml
    expect(robotsTxtRaw).toContain("Sitemap: https://lnsdeep.github.io/MrOffscreenMVP/sitemap.xml");
    expect(robotsTxtRaw).toContain("OAI-SearchBot");
    expect(robotsTxtRaw).toContain("ChatGPT-User");
    expect(robotsTxtRaw).toContain("PerplexityBot");
    expect(robotsTxtRaw).toContain("ClaudeBot");
    expect(robotsTxtRaw).toContain("Google-Extended");
    expect(robotsTxtRaw).toContain("llm/heroes/<slug>.txt");
    expect(sitemapXmlRaw).toContain("http://www.sitemaps.org/schemas/sitemap/0.9");
    expect(sitemapXmlRaw).toContain("<loc>https://lnsdeep.github.io/MrOffscreenMVP/</loc>");
    expect(sitemapXmlRaw).toContain("<loc>https://lnsdeep.github.io/MrOffscreenMVP/draft/</loc>");
    expect(sitemapXmlRaw).toContain("<loc>https://lnsdeep.github.io/MrOffscreenMVP/heroes/</loc>");
    expect(sitemapXmlRaw).not.toContain("/status/");
    expect(sitemapXmlRaw).not.toContain(".min.json");
  });

  it("renders all Bundle Integrity cards dynamically (manifest + manifest.files) and Data Sources credits", () => {
    render(<App initialBundle={bundle} />);

    const integritySection = screen.getByRole("region", {
      name: "Bundle Integrity",
    });
    const grid = integritySection.querySelector(".grid.grid-cols-1.sm\\:grid-cols-2");
    expect(grid).not.toBeNull();

    const fileEntries = Object.entries(bundle.manifest.files);
    const cards = within(integritySection).getAllByRole("article");
    expect(cards).toHaveLength(1 + fileEntries.length);

    expect(within(integritySection).getByText("data/web/manifest.min.json")).toBeInTheDocument();
    for (const [key, stat] of fileEntries) {
      expect(within(integritySection).getByText(key)).toBeInTheDocument();
      expect(within(integritySection).getByText(stat.path)).toBeInTheDocument();
      expect(
        within(integritySection).getByText(`SHA-256: ${stat.sha256.slice(0, 12)}…`),
      ).toBeInTheDocument();
    }

    const lazyKeys = fileEntries.filter(
      ([k]) => k === "hero_details" || k === "hero_builds",
    ).length;
    expect(within(integritySection).getAllByText("Eager")).toHaveLength(
      1 + fileEntries.length - lazyKeys,
    );
    expect(within(integritySection).getAllByText("Lazy")).toHaveLength(lazyKeys);

    const creditsSection = screen.getByRole("region", {
      name: "Data Sources and Credits",
    });
    expect(within(creditsSection).getAllByText(/Moonton/i).length).toBeGreaterThan(0);
    expect(within(creditsSection).getAllByText(/Fandom/i).length).toBeGreaterThan(0);
    expect(within(creditsSection).getAllByText(/MLBB Core/i).length).toBeGreaterThan(0);
  });
});
