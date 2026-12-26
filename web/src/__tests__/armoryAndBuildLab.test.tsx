import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  ReferenceCatalogBundle,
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

describe("F8/F15/F16 Armory Catalog & Custom Build Lab", () => {
  const bundle = loadRealBundle();
  const realCatalog = catalogJson as unknown as ReferenceCatalogBundle;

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

  it("exposes Build as a top-level nav tab independent from Armory", () => {
    window.history.replaceState(null, "", "/build/");
    render(<App initialBundle={bundle} dataBasePath="./data/web" />);

    const mobileNav = screen.getByRole("navigation", { name: "Primary" });
    const desktopNav = screen.getByRole("navigation", { name: "Primary desktop" });

    expect(within(mobileNav).getByRole("link", { name: "Build" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileNav).getByRole("link", { name: "Armory" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktopNav).getByRole("link", { name: "Build" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getByRole("link", { name: "Armory" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("defaults Armory Items to Completed + Popular (no potions/0g on top) and supports tier/sort switching", async () => {
    window.history.replaceState(null, "", "/armory/items/");
    render(<App initialBundle={bundle} dataBasePath="./data/web" />);

    await waitFor(() => {
      expect(screen.getByText("Sea Halberd")).toBeInTheDocument();
    });

    expect(screen.getByLabelText("Filter equipment tier")).toHaveValue("completed");
    expect(screen.getByLabelText("Sort equipment")).toHaveValue("popular");

    const catalogRegion = screen.getByRole("region", { name: "Equipment catalog" });
    const itemButtons = catalogRegion.querySelectorAll("div.grid button");
    const topItem = realCatalog.items.find((it) => it.tier === "completed" && !it.is_special);
    expect(topItem).toBeDefined();
    expect(itemButtons[0].textContent).toContain(topItem!.name);
    for (let i = 0; i < Math.min(10, itemButtons.length); i += 1) {
      expect(itemButtons[i].textContent).not.toMatch(/Potion|Throw Forbidden|Broken Heart|Allow Throw|Resonating Heart/);
    }

    // Switch tier to Basic
    fireEvent.change(screen.getByLabelText("Filter equipment tier"), {
      target: { value: "basic" },
    });
    expect(screen.getByText("Dagger")).toBeInTheDocument();

    // Switch back to Completed and sort Gold Low -> High (potions/0g still last)
    fireEvent.change(screen.getByLabelText("Filter equipment tier"), {
      target: { value: "completed" },
    });
    fireEvent.change(screen.getByLabelText("Sort equipment"), {
      target: { value: "gold-asc" },
    });
    const ascButtons = catalogRegion.querySelectorAll("div.grid button");
    expect(ascButtons[0].textContent).not.toMatch(/Potion|Throw Forbidden|Broken Heart|Allow Throw|Resonating Heart/);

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

  it("opens visual icon pickers for Spell, Emblem, Talent and filtered Equipment slots in Build Lab", async () => {
    window.history.replaceState(null, "", "/build/");
    render(<App initialBundle={bundle} dataBasePath="./data/web" />);

    await waitFor(() => {
      expect(screen.getByText("Total Bonus Stats")).toBeInTheDocument();
    });

    // Equipment slot picker defaults to Completed + Popular
    fireEvent.click(screen.getByRole("button", { name: "Select equipment slot 1" }));
    expect(screen.getByLabelText("Filter slot equipment tier")).toHaveValue("completed");
    expect(screen.getByLabelText("Sort slot equipment")).toHaveValue("popular");
    fireEvent.click(screen.getByRole("button", { name: "Close equipment picker" }));

    // Spell visual icon picker
    fireEvent.click(screen.getByRole("button", { name: "Select battle spell" }));
    const spellDialog = screen.getByRole("dialog");
    expect(within(spellDialog).getAllByRole("img").length).toBeGreaterThanOrEqual(
      realCatalog.spells.length,
    );
    fireEvent.click(within(spellDialog).getByRole("button", { name: /Inspire/i }));
    expect(window.location.search).toContain("s=20030");

    // Emblem visual icon picker
    fireEvent.click(screen.getByRole("button", { name: "Select core emblem" }));
    const emblemDialog = screen.getByRole("dialog");
    expect(within(emblemDialog).getAllByRole("img").length).toBeGreaterThanOrEqual(
      realCatalog.emblems.length,
    );
    fireEvent.click(within(emblemDialog).getByRole("button", { name: /Marksman/i }));
    expect(window.location.search).toContain("e=20012");

    // Tier 1 Talent visual icon picker
    fireEvent.click(screen.getByRole("button", { name: "Select Tier 1 talent" }));
    const talentDialog = screen.getByRole("dialog");
    expect(within(talentDialog).getAllByRole("img").length).toBeGreaterThanOrEqual(1);
    fireEvent.click(within(talentDialog).getByRole("button", { name: /Fatal/i }));
    expect(window.location.search).toContain("t=t1_fatal");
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
    expect(window.location.search).toContain("h=1");
    expect(window.location.search).toContain("s=20030");
    expect(window.location.search).toContain("e=20012");
    expect(window.location.search).toContain("t=t1_fatal");
    expect(window.location.search).toContain("i=3005%2C3003");
  });
});
