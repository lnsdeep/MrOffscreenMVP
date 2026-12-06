import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import indexHtmlRaw from "../../index.html?raw";
import llmsTxtRaw from "../../public/llms.txt?raw";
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
    expect(within(freshnessSection).getByText(/133 Heroes/)).toBeInTheDocument();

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
    expect(within(cadenceSection).getByText("Manual patch trigger")).toBeInTheDocument();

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

  it("ships web/public/llms.txt and index.html alternate link documenting website, routes, static endpoints, and GitHub repo", () => {
    expect(indexHtmlRaw).toContain('href="./llms.txt"');

    expect(llmsTxtRaw).toContain("https://lnsdeep.github.io/MrOffscreenMVP/");
    expect(llmsTxtRaw).toContain("https://github.com/lnsdeep/MrOffscreenMVP");
    for (const route of ["#/tier-list", "#/draft", "#/heroes", "#/status"]) {
      expect(llmsTxtRaw).toContain(route);
    }
    for (const endpoint of [
      "data/web/manifest.min.json",
      "data/web/heroes.min.json",
      "data/web/tier_lists.min.json",
      "data/web/matrices.min.json",
      "data/web/hero_details.min.json",
      "data/analytics/tier_lists.csv",
      "data/analytics/tier_lists_by_lane.csv",
      "data/analytics/tier_lists_by_role.csv",
      "data/analytics/counter_matrix_base.csv",
      "data/analytics/synergy_matrix_base.csv",
    ]) {
      expect(llmsTxtRaw).toContain(endpoint);
    }
  });

  it("renders all 5 Bundle Integrity cards (manifest + 4 manifest.files) in responsive 1-col / 2-col grid", () => {
    render(<App initialBundle={bundle} />);

    const integritySection = screen.getByRole("region", {
      name: "Bundle Integrity",
    });
    const grid = integritySection.querySelector(".grid.grid-cols-1.sm\\:grid-cols-2");
    expect(grid).not.toBeNull();

    const cards = within(integritySection).getAllByRole("article");
    expect(cards).toHaveLength(5);

    expect(within(integritySection).getByText("data/web/manifest.min.json")).toBeInTheDocument();
    for (const [key, stat] of Object.entries(bundle.manifest.files)) {
      expect(within(integritySection).getByText(key)).toBeInTheDocument();
      expect(within(integritySection).getByText(stat.path)).toBeInTheDocument();
      expect(
        within(integritySection).getByText(`SHA-256: ${stat.sha256.slice(0, 12)}…`),
      ).toBeInTheDocument();
    }

    // hero_details is Lazy; others are Eager
    expect(within(integritySection).getAllByText("Eager")).toHaveLength(4);
    expect(within(integritySection).getAllByText("Lazy")).toHaveLength(1);
  });
});
