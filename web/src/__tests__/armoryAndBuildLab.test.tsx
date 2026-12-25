import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import heroBuildsJson from "../../../data/web/hero_builds.min.json";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import catalogJson from "../../../data/web/reference_catalog.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import App from "../App";
import { resetHeroBuildsCache, resetReferenceCatalogCache } from "../data/loader";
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

describe("F8 Armory Catalog & Custom Build Lab", () => {
  const bundle = loadRealBundle();

  beforeEach(() => {
    window.localStorage.clear();
    resetReferenceCatalogCache();
    resetHeroBuildsCache();
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("reference_catalog.min.json")) {
        return Promise.resolve(
          new Response(JSON.stringify(catalogJson), { status: 200 }),
        );
      }
      if (url.endsWith("hero_builds.min.json")) {
        return Promise.resolve(
          new Response(JSON.stringify(heroBuildsJson), { status: 200 }),
        );
      }
      return Promise.resolve(new Response("not found", { status: 404 }));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("renders Armory Items, Spells, and Emblems/Talents tabs with filtering", async () => {
    window.history.replaceState(null, "", "/armory/items/");
    render(<App initialBundle={bundle} dataBasePath="./data/web" />);

    await waitFor(() => {
      expect(screen.getByText("Sea Halberd")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Search equipment"), {
      target: { value: "Windtalker" },
    });
    expect(screen.getByText("Windtalker")).toBeInTheDocument();
    expect(screen.queryByText("Sea Halberd")).not.toBeInTheDocument();

    // Switch to Spells tab
    fireEvent.click(screen.getByRole("link", { name: /Spells/i }));
    await waitFor(() => {
      expect(screen.getByText("Retribution")).toBeInTheDocument();
      expect(screen.getByText("Flicker")).toBeInTheDocument();
    });

    // Switch to Emblems tab
    fireEvent.click(screen.getByRole("link", { name: /Emblems/i }));
    await waitFor(() => {
      expect(screen.getByText(/Core Emblems \(Level 60\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Tier 3 — Core Talents/i)).toBeInTheDocument();
    });
  });

  it("loads shareable Custom Build Lab URL and computes live aggregated stats", async () => {
    window.history.replaceState(
      null,
      "",
      "/build/?h=1&l=gold&s=20030&e=20012&t=t1_fatal&i=3005,3003",
    );
    render(<App initialBundle={bundle} dataBasePath="./data/web" />);

    await waitFor(() => {
      expect(screen.getByText("Total Bonus Stats")).toBeInTheDocument();
    });
    expect(screen.getByText("Miya")).toBeInTheDocument();
    expect(screen.getAllByText("Windtalker").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Berserker's Fury").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Copy Share Link")).toBeInTheDocument();
    expect(screen.getByText(/Active Passives & Talents/i)).toBeInTheDocument();
  });
});
