import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import App from "../App";
import { AddToDraftPopover } from "../components/AddToDraftPopover";
import { HeroAvatar } from "../components/HeroAvatar";
import { LaneIcon } from "../components/LaneIcon";
import { LANE_ORDER } from "../data/lanes";
import { getTierRowsForView } from "../data/loader";
import type {
  BootBundle,
  HeroesBundle,
  ManifestData,
  MatricesBundle,
  TierListsBundle,
} from "../data/types";
import {
  createEmptyDraft,
  loadDraftState,
  normalizeSlotArray,
} from "../state/persistence";

function loadRealBundle(): BootBundle {
  return {
    manifest: manifestJson as unknown as ManifestData,
    heroes: heroesJson as unknown as HeroesBundle,
    tierLists: tierListsJson as unknown as TierListsBundle,
    matrices: matricesJson as unknown as MatricesBundle,
  };
}

describe("Batch 3 SPA & Tab 1 Meta Tier List", () => {
  const bundle = loadRealBundle();

  beforeEach(() => {
    window.localStorage.clear();
    window.location.hash = "#/tier-list";
  });

  it("defaults to glory 7d and renders top 5 heroes with Match Presence and Contest", () => {
    render(<App initialBundle={bundle} />);

    const rankSelect = screen.getByLabelText("Rank tier") as HTMLSelectElement;
    const daysSelect = screen.getByLabelText("Timeframe") as HTMLSelectElement;
    expect(rankSelect.value).toBe("glory");
    expect(daysSelect.value).toBe("7");

    expect(
      screen.getByText(String(bundle.manifest.hero_count), { selector: "strong" }),
    ).toBeInTheDocument();

    const expectedRows = getTierRowsForView({
      tierLists: bundle.tierLists,
      heroes: bundle.heroes,
      sliceKey: "glory:7",
      lane: "all",
      role: "all",
      normalizeByRole: false,
    });

    // Check top 5 overall heroes in glory:7
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    for (let i = 0; i < 5; i += 1) {
      const hero = bundle.heroes[String(expectedRows[i].hero_id)];
      expect(within(rows[i + 1]).getByText(hero.name)).toBeInTheDocument();
    }
    const second = expectedRows[1];
    expect(
      within(rows[2]).getByText(`${(second.match_presence * 100).toFixed(1)}%`),
    ).toBeInTheDocument();
    expect(
      within(rows[2]).getByText(`${(second.ban_rate * 100).toFixed(1)}%`),
    ).toBeInTheDocument();
    expect(
      within(rows[2]).getByText(`${(second.contest_rate * 100).toFixed(1)}%`),
    ).toBeInTheDocument();
  });

  it("filters by lane (computing client-side lane-normalized rankings) and supports Rank Delta", () => {
    render(<App initialBundle={bundle} />);

    const expectedGold = getTierRowsForView({
      tierLists: bundle.tierLists,
      heroes: bundle.heroes,
      sliceKey: "glory:7",
      lane: "gold",
      role: "all",
      normalizeByRole: false,
    });
    const expectedAll = getTierRowsForView({
      tierLists: bundle.tierLists,
      heroes: bundle.heroes,
      sliceKey: "glory:7",
      lane: "all",
      role: "all",
      normalizeByRole: false,
    });
    const expectedEpic = getTierRowsForView({
      tierLists: bundle.tierLists,
      heroes: bundle.heroes,
      sliceKey: "epic:7",
      lane: "all",
      role: "all",
      normalizeByRole: false,
    });

    const goldTab = screen.getByRole("tab", { name: "Gold Lane" });
    fireEvent.mouseDown(goldTab);
    fireEvent.click(goldTab);

    const table = screen.getByRole("table");
    const goldRows = within(table).getAllByRole("row");
    expect(
      within(goldRows[1]).getByText(
        bundle.heroes[String(expectedGold[0].hero_id)].name,
      ),
    ).toBeInTheDocument();
    expect(
      within(goldRows[2]).getByText(
        bundle.heroes[String(expectedGold[1].hero_id)].name,
      ),
    ).toBeInTheDocument();

    // Switch back to All lanes and enable Rank Delta vs Epic
    const allTab = screen.getByRole("tab", { name: /All/i });
    fireEvent.mouseDown(allTab);
    fireEvent.click(allTab);

    const deltaSelect = screen.getByLabelText(
      "Compare rank delta",
    ) as HTMLSelectElement;
    fireEvent.change(deltaSelect, { target: { value: "epic" } });

    expect(screen.getByText(/Comparing vs Epic/i)).toBeInTheDocument();
    const topGlory = expectedAll[0];
    const topEpic = expectedEpic.find((r) => r.hero_id === topGlory.hero_id)!;
    const delta = topGlory.meta_score - topEpic.meta_score;
    const expectedDeltaLabel = `Δ${delta > 0 ? "+" : ""}${delta.toFixed(1)}`;
    expect(within(table).getByText(expectedDeltaLabel)).toBeInTheDocument();
  });

  it("shows empty state and resets filters cleanly", () => {
    render(<App initialBundle={bundle} />);

    const searchInput = screen.getByLabelText("Search heroes");
    fireEvent.change(searchInput, { target: { value: "NoSuchHeroXYZ" } });

    expect(screen.getByText(/No heroes match/i)).toBeInTheDocument();
    const resetBtn = screen.getByRole("button", { name: "Reset Filters" });
    fireEvent.click(resetBtn);

    expect(
      screen.getByText(String(bundle.manifest.hero_count), { selector: "strong" }),
    ).toBeInTheDocument();
  });

  it("adds hero via [+ Draft] Radix Popover to localStorage and displays in #/draft preview", () => {
    render(<App initialBundle={bundle} />);

    const topHeroId = bundle.tierLists.slices["glory:7"].hero_id[0];
    const topHero = bundle.heroes[String(topHeroId)];

    const addButtons = screen.getAllByRole("button", {
      name: `Add ${topHero.name} to draft`,
    });
    fireEvent.click(addButtons[0]);

    const bluePickBtn = screen.getByRole("button", {
      name: /Blue Pick \(Ally\)/i,
    });
    fireEvent.click(bluePickBtn);

    expect(screen.getByText("Added to Blue")).toBeInTheDocument();

    const saved = JSON.parse(
      window.localStorage.getItem("mlbb_draftlab_draft_v1") ?? "{}",
    );
    expect(saved.allyIds).toContain(topHeroId);

    const openDraftBtn = screen.getByRole("button", { name: /Open Draft/i });
    fireEvent.click(openDraftBtn);

    expect(
      screen.getByRole("heading", { name: /5v5 Draft Room/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(topHero.name)).toBeInTheDocument();
  });

  it("links hero avatar and name on Meta tab to /heroes/<slug>/ while keeping [+ Draft] separate", () => {
    render(<App initialBundle={bundle} />);
    const topHeroId = bundle.tierLists.slices["glory:7"].hero_id[0];
    const topHero = bundle.heroes[String(topHeroId)];
    const links = screen.getAllByRole("link", { name: new RegExp(topHero.name, "i") });
    expect(links.length).toBeGreaterThanOrEqual(1);
    expect(links[0].getAttribute("href")).toContain("/heroes/");
  });

  it("desktop table [+ Draft] popover remains mounted after draft mutation and navigates via Open Draft", () => {
    render(<App initialBundle={bundle} />);

    const topHeroId = bundle.tierLists.slices["glory:7"].hero_id[0];
    const topHero = bundle.heroes[String(topHeroId)];

    const table = screen.getByRole("table");
    const desktopAddBtn = within(table).getByRole("button", {
      name: `Add ${topHero.name} to draft`,
    });
    fireEvent.click(desktopAddBtn);

    const bluePickBtn = screen.getByRole("button", {
      name: /Blue Pick \(Ally\)/i,
    });
    fireEvent.click(bluePickBtn);

    expect(screen.getByText("Added to Blue")).toBeInTheDocument();
    const openDraftBtn = screen.getByRole("button", { name: "Open Draft →" });
    expect(openDraftBtn).toBeInTheDocument();
    expect(
      within(table).getByRole("button", {
        name: `${topHero.name} is already in draft`,
      }),
    ).toBeInTheDocument();

    fireEvent.click(openDraftBtn);
    expect(window.location.pathname).toMatch(/\/draft\/$/);
    expect(
      screen.getByRole("heading", { name: /5v5 Draft Room/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(topHero.name)).toBeInTheDocument();
  });

  it("navigates across all 4 hash routes without errors", () => {
    window.location.hash = "#/heroes";
    render(<App initialBundle={bundle} />);
    expect(
      screen.getByRole("heading", { name: /Hero & Matchup Explorer/i }),
    ).toBeInTheDocument();

    window.location.hash = "#/status";
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(
      screen.getByRole("heading", { name: /Data Freshness & Model Trust/i }),
    ).toBeInTheDocument();
    const counterSignPct = (
      bundle.manifest.model_metrics.counter_model!.sign_accuracy * 100
    ).toFixed(1);
    expect(screen.getByText(new RegExp(`${counterSignPct}%`))).toBeInTheDocument();

    window.location.hash = "#/draft";
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(
      screen.getByRole("heading", { name: /5v5 Draft Room/i }),
    ).toBeInTheDocument();
  });

  it("HeroAvatar falls back through image chain to SVG monogram on error", () => {
    const hero = bundle.heroes["130"]; // Obsidia (no squarehead, has head + head_url)
    const { container } = render(
      <HeroAvatar hero={hero} preferredKind="squarehead" />,
    );

    const firstImg = container.querySelector("img") as HTMLImageElement;
    expect(firstImg.getAttribute("src")).toBe(`./${hero.images.head}`);
    fireEvent.error(firstImg);

    const secondImg = container.querySelector("img") as HTMLImageElement;
    expect(secondImg.getAttribute("src")).toBe(hero.head_url);
    fireEvent.error(secondImg);

    const svg = container.querySelector(
      'svg[data-avatar-fallback="monogram"]',
    );
    expect(svg).not.toBeNull();
    expect(svg?.textContent).toBe("OB");
  });

  it("LaneIcon falls back to 5 inline SVG lane icons when CDN images fail", () => {
    for (const lane of LANE_ORDER) {
      const { container } = render(
        <LaneIcon lane={lane} manifest={bundle.manifest} />,
      );
      const img = container.querySelector("img");
      expect(img).not.toBeNull();
      fireEvent.error(img as HTMLImageElement);

      const fallbackSvg = container.querySelector(
        `svg[data-lane-fallback="${lane}"]`,
      );
      expect(fallbackSvg).not.toBeNull();
    }
  });

  it("AddToDraftPopover renders Open Draft button with >= 44px target class and navigates on click", () => {
    const hero = bundle.heroes["88"];
    const onAdd = vi.fn(() => ({
      draft: createEmptyDraft(),
      status: "added" as const,
      message: "Added to Blue",
    }));
    const onNavigate = vi.fn();

    render(
      <AddToDraftPopover
        hero={hero}
        inDraft={false}
        onAdd={onAdd}
        onNavigate={onNavigate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add Masha to draft" }));
    fireEvent.click(screen.getByRole("button", { name: /Blue Pick \(Ally\)/i }));

    const openDraftBtn = screen.getByRole("button", { name: "Open Draft →" });
    expect(openDraftBtn).toHaveClass("min-h-[44px]");
    expect(openDraftBtn).toHaveClass("inline-flex");
    expect(openDraftBtn).toHaveClass("items-center");

    fireEvent.click(openDraftBtn);
    expect(onNavigate).toHaveBeenCalledWith("draft");
  });

  it("normalizeSlotArray and loadDraftState sanitize malformed localStorage draft payloads", () => {
    expect(
      normalizeSlotArray<number | null>(
        ["evil", -3, 0, 1.5, 88, { bad: true }],
        5,
        null,
      ),
    ).toEqual([null, null, null, null, 88]);

    expect(normalizeSlotArray<number | null>("not-an-array", 5, null)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);

    window.localStorage.setItem(
      "mlbb_draftlab_draft_v1",
      JSON.stringify({
        allyIds: ["evil", 88, 0, -5, 1.25],
        enemyIds: [null, "130", 130, {}, false],
        allyLanes: ["exp", "not_a_lane", 42, null, "gold"],
        enemyLanes: ["bad", "mid"],
        bans: ["hack", -1, 0, 2.5, 132],
        banLimit: 10,
      }),
    );

    const loaded = loadDraftState();
    expect(loaded.allyIds).toEqual([null, 88, null, null, null]);
    expect(loaded.enemyIds).toEqual([null, null, 130, null, null]);
    expect(loaded.allyLanes).toEqual(["exp", null, null, null, "gold"]);
    expect(loaded.enemyLanes).toEqual([null, "mid", null, null, null]);
    expect(loaded.bans).toEqual([132]);
  });
});
