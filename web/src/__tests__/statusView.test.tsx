import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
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

    // Counter model metrics
    expect(within(modelSection).getByText(/4,398 observed edges/i)).toBeInTheDocument();
    expect(within(modelSection).getByText("0.0395")).toBeInTheDocument();
    expect(within(modelSection).getByText("0.0356")).toBeInTheDocument();
    expect(within(modelSection).getByText("0.0304")).toBeInTheDocument();
    expect(within(modelSection).getByText("77.6%")).toBeInTheDocument();

    // Synergy model metrics
    expect(within(modelSection).getByText(/1,330 observed edges/i)).toBeInTheDocument();
    expect(within(modelSection).getByText("0.0386")).toBeInTheDocument();
    expect(within(modelSection).getByText("0.0559")).toBeInTheDocument();
    expect(within(modelSection).getByText("0.0316")).toBeInTheDocument();
    expect(within(modelSection).getByText("65.0%")).toBeInTheDocument();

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
