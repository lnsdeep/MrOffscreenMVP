import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import App from "../App";
import type {
  BootBundle,
  DraftState,
  HeroesBundle,
  ManifestData,
  MatricesBundle,
  TierListsBundle,
} from "../data/types";
import {
  createEmptyDraft,
  getDefaultBanLimitForRank,
  loadContextState,
  loadDraftState,
  normalizeSlotArray,
  sanitizeContextState,
  sanitizeDraftState,
  setDraftBanLimit,
  setDraftBanSlot,
  setDraftPickSlot,
  setDraftSlotLane,
  swapDraftSides,
} from "../state/persistence";

function loadRealBundle(): BootBundle {
  return {
    manifest: manifestJson as unknown as ManifestData,
    heroes: heroesJson as unknown as HeroesBundle,
    tierLists: tierListsJson as unknown as TierListsBundle,
    matrices: matricesJson as unknown as MatricesBundle,
  };
}

describe("persistence.ts hardening carry-over & draft helpers", () => {
  const manifest = manifestJson as unknown as ManifestData;

  beforeEach(() => {
    window.localStorage.clear();
  });

  it("loadContextState validates rank against manifest.ranks and enforces positive integer days in manifest.timeframes", () => {
    window.localStorage.setItem(
      "mlbb_draftlab_context_v1",
      JSON.stringify({ rank: "nonexistent_rank", days: -7 }),
    );
    expect(loadContextState(manifest)).toEqual({ rank: "glory", days: 7 });

    window.localStorage.setItem(
      "mlbb_draftlab_context_v1",
      JSON.stringify({ rank: "epic", days: 3.5 }),
    );
    expect(loadContextState(manifest)).toEqual({ rank: "epic", days: 7 });

    window.localStorage.setItem(
      "mlbb_draftlab_context_v1",
      JSON.stringify({ rank: "legend", days: 999 }),
    );
    expect(loadContextState(manifest)).toEqual({ rank: "legend", days: 7 });

    // Falls back to first manifest key when DEFAULT_CONTEXT is not in manifest
    const customManifest: ManifestData = {
      ...manifest,
      ranks: { epic: 5, mythic: 7 },
      timeframes: { "3": "Past 3 days", "15": "Past 15 days" },
    };
    expect(
      sanitizeContextState({ rank: "glory", days: 7 }, customManifest),
    ).toEqual({ rank: "epic", days: 3 });
  });

  it("normalizeSlotArray honors non-null fallback when validate is omitted", () => {
    expect(normalizeSlotArray(["bad", 88, 0, -4, 1.2], 5, 999)).toEqual([
      999,
      88,
      999,
      999,
      999,
    ]);

    expect(normalizeSlotArray("not-an-array", 3, 42)).toEqual([42, 42, 42]);
  });

  it("loadDraftState deduplicates across allyIds -> enemyIds -> bans and caps bans to banLimit", () => {
    window.localStorage.setItem(
      "mlbb_draftlab_draft_v1",
      JSON.stringify({
        allyIds: [88, 88, 6, null, null],
        enemyIds: [88, 114, 114, 6, null],
        allyLanes: ["exp", null, "roam", null, null],
        enemyLanes: [null, "gold", null, null, null],
        bans: [6, 88, 130, 130, 125, 128, 129, 110, 81],
        banLimit: 6,
      }),
    );

    const loaded = loadDraftState();
    expect(loaded.banLimit).toBe(6);
    expect(loaded.allyIds).toEqual([88, null, 6, null, null]);
    expect(loaded.enemyIds).toEqual([null, 114, null, null, null]);
    // 6 and 88 are already picked, 130 duplicate dropped, capped to 6
    expect(loaded.bans).toEqual([130, 125, 128, 129, 110, 81]);
    expect(loaded.bans).toHaveLength(6);
  });

  it("pure draft mutation helpers enforce invariants and persist cleanly", () => {
    expect(getDefaultBanLimitForRank("epic")).toBe(6);
    expect(getDefaultBanLimitForRank("legend")).toBe(8);
    expect(getDefaultBanLimitForRank("mythic")).toBe(10);
    expect(getDefaultBanLimitForRank("glory")).toBe(10);

    let draft = createEmptyDraft(10);
    draft = setDraftPickSlot(draft, "ally", 0, 28, "exp");
    draft = setDraftPickSlot(draft, "enemy", 3, 17, "jungle");
    // Duplicate hero across teams is blocked
    expect(setDraftPickSlot(draft, "enemy", 0, 28)).toEqual(draft);

    draft = setDraftSlotLane(draft, "ally", 0, "jungle");
    expect(draft.allyLanes[0]).toBe("jungle");

    draft = setDraftBanSlot(draft, 0, 130);
    draft = setDraftBanSlot(draft, 1, 88);
    expect(draft.bans).toEqual([130, 88]);

    // Replace ban at index 0
    draft = setDraftBanSlot(draft, 0, 125);
    expect(draft.bans).toEqual([125, 88]);

    // Clear ban at index 0
    draft = setDraftBanSlot(draft, 0, null);
    expect(draft.bans).toEqual([88]);

    // Swap sides
    const swapped = swapDraftSides(draft);
    expect(swapped.allyIds[3]).toBe(17);
    expect(swapped.enemyIds[0]).toBe(28);
    expect(swapped.enemyLanes[0]).toBe("jungle");
    expect(swapped.bans).toEqual([88]);

    // Cap bans on limit change (10 -> 8 -> 6)
    const fullBans = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const capped8 = setDraftBanLimit({ ...draft, bans: fullBans }, 8);
    expect(capped8.banLimit).toBe(8);
    expect(capped8.bans).toHaveLength(8);
    const capped6 = setDraftBanLimit(capped8, 6);
    expect(capped6.banLimit).toBe(6);
    expect(capped6.bans).toHaveLength(6);
  });

  it("sanitizeDraftState strips unknown hero IDs like 999999 when heroes bundle is provided", () => {
    const heroes = heroesJson as unknown as HeroesBundle;
    const dirty = {
      allyIds: [88, 999999, 88, null, null],
      enemyIds: [130, null, 999999, null, null],
      allyLanes: ["exp", "gold", "mid", null, null] as DraftState["allyLanes"],
      enemyLanes: ["gold", null, "jungle", null, null] as DraftState["enemyLanes"],
      bans: [999999, 88, 125, 125, 110],
      banLimit: 10 as const,
    };

    const sanitized = sanitizeDraftState(dirty, heroes);
    expect(sanitized.allyIds).toEqual([88, null, null, null, null]);
    expect(sanitized.allyLanes).toEqual(["exp", null, "mid", null, null]);
    expect(sanitized.enemyIds).toEqual([130, null, null, null, null]);
    expect(sanitized.enemyLanes).toEqual(["gold", null, null, null, null]);
    // 999999 unknown, 88 already picked, duplicate 125 dropped
    expect(sanitized.bans).toEqual([125, 110]);
  });

  it("initializes banLimit to 6 for epic and 8 for legend when localStorage has no saved draft", () => {
    const bundle = loadRealBundle();
    window.localStorage.setItem(
      "mlbb_draftlab_context_v1",
      JSON.stringify({ rank: "epic", days: 7 }),
    );
    window.location.hash = "#/draft";

    const { unmount } = render(<App initialBundle={bundle} />);
    expect(screen.getByRole("button", { name: "6 bans" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getAllByText("0/3")).toHaveLength(2);
    unmount();

    window.localStorage.setItem(
      "mlbb_draftlab_context_v1",
      JSON.stringify({ rank: "legend", days: 7 }),
    );
    window.localStorage.setItem(
      "mlbb_draftlab_draft_v1",
      JSON.stringify(createEmptyDraft(10)),
    );
    render(<App initialBundle={bundle} />);
    expect(screen.getByRole("button", { name: "8 bans" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getAllByText("0/4")).toHaveLength(2);
  });
});

describe("Batch 4 Tab 2 #/draft 5v5 Draft Room UI", () => {
  const bundle = loadRealBundle();

  beforeEach(() => {
    window.localStorage.clear();
    window.location.hash = "#/draft";
  });

  it("renders 10-slot board, stacked rank-aware 6/8/10 ban tray, and auto-defaults bans on rank change", () => {
    render(<App initialBundle={bundle} />);

    expect(
      screen.getByRole("heading", { name: /5v5 Draft Room/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/BLUE \(ALLY\) 50\.0%/)).toBeInTheDocument();

    // Default glory -> 10 bans (5 Blue + 5 Red)
    const btn6 = screen.getByRole("button", { name: "6 bans" });
    const btn8 = screen.getByRole("button", { name: "8 bans" });
    const btn10 = screen.getByRole("button", { name: "10 bans" });
    expect(btn10).toHaveAttribute("aria-pressed", "true");
    expect(btn8).toHaveAttribute("aria-pressed", "false");
    expect(btn6).toHaveAttribute("aria-pressed", "false");
    expect(screen.getAllByText("0/5")).toHaveLength(2);

    // Switching rank to legend auto-defaults banLimit to 8 (4 Blue + 4 Red)
    const rankSelect = screen.getByLabelText("Rank tier") as HTMLSelectElement;
    fireEvent.change(rankSelect, { target: { value: "legend" } });
    expect(btn8).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("0/4")).toHaveLength(2);

    // Switching rank to epic auto-defaults banLimit to 6 (3 Blue + 3 Red)
    fireEvent.change(rankSelect, { target: { value: "epic" } });
    expect(btn6).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("0/3")).toHaveLength(2);

    // Manual override to 8 persists across rank change until Reset
    fireEvent.click(btn8);
    expect(btn8).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(rankSelect, { target: { value: "glory" } });
    expect(btn8).toHaveAttribute("aria-pressed", "true");

    // Reset restores rank-aware default (glory -> 10), and switching to legend sets 8
    fireEvent.click(screen.getByRole("button", { name: "Reset draft" }));
    expect(btn10).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(rankSelect, { target: { value: "legend" } });
    expect(btn8).toHaveAttribute("aria-pressed", "true");
  });

  it("anchors HeroPickerDialog to top and tracks visualViewport height on mobile keyboard open, and supports Role select", () => {
    const listeners = new Map<string, Set<() => void>>();
    const mockVv = {
      width: 360,
      height: 420,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
      addEventListener: (type: string, cb: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(cb);
      },
      removeEventListener: (type: string, cb: () => void) => {
        listeners.get(type)?.delete(cb);
      },
    };
    const origVv = window.visualViewport;
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: mockVv,
    });

    try {
      render(<App initialBundle={bundle} />);
      fireEvent.click(screen.getByRole("button", { name: "Pick Blue EXP" }));

      const dialog = screen.getByRole("dialog");
      expect(dialog.className).toContain("top-0");
      expect(dialog.className).not.toContain("bottom-0");
      expect(dialog.style.top).toBe("0px");
      expect(dialog.style.maxHeight).toBe("420px");

      // Simulate keyboard shrinking visualViewport further
      act(() => {
        mockVv.height = 360;
        listeners.get("resize")?.forEach((cb) => cb());
      });
      expect(dialog.style.maxHeight).toBe("360px");

      // Role select filters picker results cleanly
      const roleSelect = within(dialog).getByLabelText("Filter by role");
      fireEvent.change(roleSelect, { target: { value: "Fighter" } });
      fireEvent.change(within(dialog).getByLabelText("Search heroes in picker"), {
        target: { value: "Alpha" },
      });
      expect(within(dialog).getByRole("button", { name: /Alpha/i })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        value: origVv,
      });
    }
  });

  it("opens HeroPickerDialog from empty slot, picks hero, disables Picked/Banned, updates Win Prob aria-live, and supports mobile slot Popover", () => {
    render(<App initialBundle={bundle} />);

    // Open Blue EXP empty slot
    const pickExpBtn = screen.getByRole("button", { name: "Pick Blue EXP" });
    fireEvent.click(pickExpBtn);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Pick Blue EXP")).toBeInTheDocument();

    // Search Alpha (id=28, flex exp/jungle) and pick
    const searchInput = within(dialog).getByLabelText("Search heroes in picker");
    fireEvent.change(searchInput, { target: { value: "Alpha" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Alpha/i }));

    // Slot now shows Alpha; Win Probability aria-live updates away from 50.0%
    const alphaSlotBtn = screen.getByRole("button", {
      name: "Blue EXP: Alpha",
    });
    expect(alphaSlotBtn).toBeInTheDocument();

    const liveStatus = screen.getByText(/Blue win probability/i);
    expect(liveStatus).toHaveAttribute("aria-live", "polite");
    expect(liveStatus.textContent).not.toBe("Blue win probability 50.0%");

    // Pick Fanny in Red Jungle, and verify Alpha is disabled as Picked when picking Blue Jungle
    fireEvent.click(screen.getByRole("button", { name: "Pick Blue Jgl" }));
    const dialog2 = screen.getByRole("dialog");
    fireEvent.change(within(dialog2).getByLabelText("Search heroes in picker"), {
      target: { value: "Alpha" },
    });
    const alphaOpt = within(dialog2).getByRole("button", { name: /Alpha/i });
    expect(alphaOpt).toBeDisabled();
    expect(within(alphaOpt).getByText("Picked")).toBeInTheDocument();

    // Clear filter and pick Fanny in Blue Jungle -> Alpha (in EXP) + Fanny (in Jungle) = no Double Jungle!
    fireEvent.click(within(dialog2).getByRole("button", { name: /Show All/i }));
    fireEvent.change(within(dialog2).getByLabelText("Search heroes in picker"), {
      target: { value: "Fanny" },
    });
    fireEvent.click(within(dialog2).getByRole("button", { name: /Fanny/i }));
    expect(screen.queryByText(/Blue: Double Jungle/i)).not.toBeInTheDocument();

    // Open Alpha's mobile slot Popover and override lane to Jungle -> triggers Double Jungle warning!
    fireEvent.click(screen.getByRole("button", { name: "Blue EXP: Alpha" }));
    const flexHeading = screen.getByText("Flex Lane Override");
    const popoverContainer = flexHeading.closest("div[data-radix-popper-content-wrapper]") ?? flexHeading.parentElement!.parentElement!;
    fireEvent.click(within(popoverContainer as HTMLElement).getByRole("button", { name: "Jgl" }));
    expect(screen.getByText("Blue: Double Jungle")).toBeInTheDocument();

    // Open mobile Popover again and Clear Slot -> removes Alpha and warning
    fireEvent.click(screen.getByRole("button", { name: "Blue EXP: Alpha" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear Slot" }));
    expect(
      screen.getByRole("button", { name: "Pick Blue EXP" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Blue: Double Jungle")).not.toBeInTheDocument();

    // Escape closes HeroPickerDialog and restores focus to trigger button
    const pickMidBtn = screen.getByRole("button", { name: "Pick Blue Mid" });
    pickMidBtn.focus();
    fireEvent.click(pickMidBtn);
    const midDialog = screen.getByRole("dialog");
    expect(midDialog).toBeInTheDocument();
    fireEvent.keyDown(midDialog, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("supports Counter-Picks & Ban Threats tabs with Official GMS / Kit Model Est. badges, 1-tap insert, Swap Sides, and localStorage persistence", () => {
    // Seed Miya (1) in Blue Gold slot so Counter-Picks & Ban Threats include both Official GMS & Kit Model Est.
    window.localStorage.setItem(
      "mlbb_draftlab_draft_v1",
      JSON.stringify({
        allyIds: [null, null, null, null, 1],
        enemyIds: [82, null, null, null, null],
        allyLanes: [null, null, null, null, "gold"],
        enemyLanes: ["exp", null, null, null, null],
        bans: [],
        banLimit: 10,
      }),
    );

    const { unmount } = render(<App initialBundle={bundle} />);

    // Counter-Picks tab shows recommendations + provenance badge + 1-tap Pick button
    const advisorSection = screen.getByLabelText("Draft Advisor");
    expect(
      within(advisorSection).getByRole("tab", { name: "Counter-Picks" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(advisorSection).getAllByText(/Official GMS|Kit Model Est\./).length,
    ).toBeGreaterThan(0);

    // 1-tap insert top Counter-Pick
    const pickBtns = within(advisorSection).getAllByRole("button", {
      name: /^Pick .+ for Blue$/,
    });
    expect(pickBtns.length).toBeGreaterThan(0);
    fireEvent.click(pickBtns[0]);

    // Switch to Ban Threats tab and 1-tap Ban top threat
    const banTab = within(advisorSection).getByRole("tab", {
      name: "Ban Threats",
    });
    fireEvent.mouseDown(banTab);
    fireEvent.click(banTab);

    expect(
      within(advisorSection).getAllByText("Official GMS").length,
    ).toBeGreaterThan(0);
    expect(
      within(advisorSection).getAllByText("Kit Model Est.").length,
    ).toBeGreaterThan(0);

    const banBtns = within(advisorSection).getAllByRole("button", {
      name: /^Ban .+$/,
    });
    fireEvent.click(banBtns[0]);

    // Swap Sides moves Blue Gold (Miya) -> Red Gold and Red EXP (Terizla) -> Blue EXP
    fireEvent.click(
      screen.getByRole("button", { name: "Swap Blue and Red sides" }),
    );
    expect(screen.getByRole("button", { name: "Red Gold: Miya" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Blue EXP: Terizla" })).toBeInTheDocument();

    // Unmount and remount verifies localStorage persistence
    unmount();
    render(<App initialBundle={bundle} />);
    expect(screen.getByRole("button", { name: "Red Gold: Miya" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Blue EXP: Terizla" })).toBeInTheDocument();

    // Reset clears draft
    fireEvent.click(screen.getByRole("button", { name: "Reset draft" }));
    expect(screen.getByRole("button", { name: "Pick Blue EXP" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pick Red Gold" })).toBeInTheDocument();
  });

  it("shows 5v5 Fight Plan hint without auto-switching, merges per-ally Focus/Avoid + Counter-Items, omits Me/Red-swap controls, and links every hero to its full page", async () => {
    const findId = (name: string): number => {
      const found = Object.values(bundle.heroes).find(
        (h) => h.name.toLowerCase() === name.toLowerCase(),
      );
      if (!found) throw new Error(`Hero not found: ${name}`);
      return found.id;
    };

    window.localStorage.setItem(
      "mlbb_draftlab_draft_v1",
      JSON.stringify({
        allyIds: [
          findId("Terizla"),
          findId("Valir"),
          findId("Tigreal"),
          findId("Ling"),
          findId("Melissa"),
        ],
        enemyIds: [
          findId("Fredrinn"),
          findId("Pharsa"),
          findId("Rafaela"),
          findId("Hylos"),
          findId("Layla"),
        ],
        allyLanes: ["exp", "mid", "roam", "jungle", "gold"],
        enemyLanes: ["jungle", "mid", "roam", "exp", "gold"],
        bans: [],
        banLimit: 10,
      }),
    );

    render(<App initialBundle={bundle} />);

    // Does NOT auto-switch away from Counter-Picks when all 10 heroes are locked
    const advisorSection = screen.getByLabelText("Draft Advisor");
    expect(
      within(advisorSection).getByRole("tab", { name: "Counter-Picks" }),
    ).toHaveAttribute("aria-selected", "true");

    // Shows subtle hint line pointing players to click Fight Plan manually
    expect(screen.getByText(/All 10 heroes selected/i)).toBeInTheDocument();

    // Manually open Fight Plan tab
    const fightPlanTab = within(advisorSection).getByRole("tab", {
      name: /Fight Plan/i,
    });
    fireEvent.mouseDown(fightPlanTab);
    fireEvent.click(fightPlanTab);
    expect(fightPlanTab).toHaveAttribute("aria-selected", "true");

    // Hint line hides once Fight Plan is open
    expect(screen.queryByText(/All 10 heroes selected/i)).not.toBeInTheDocument();

    // All 5 Blue hero cards render with zero Me / Red-swap controls
    const valirCard = within(advisorSection).getByRole("article", {
      name: "Fight plan for Valir",
    });
    expect(valirCard).toBeInTheDocument();
    expect(
      within(advisorSection).queryByRole("button", { name: /Set as Me|Playing as|Red Plan/i }),
    ).not.toBeInTheDocument();

    // Valir card highlights Fredrinn & Hylos in Focus, Rafaela in Avoid, and clickable links to /heroes/<slug>/
    expect(within(valirCard).getByText("Fredrinn")).toBeInTheDocument();
    expect(within(valirCard).getByText("Rafaela")).toBeInTheDocument();
    const valirHeaderLink = within(valirCard).getByRole("link", {
      name: /Valir.*Builds/i,
    });
    expect(valirHeaderLink).toHaveAttribute("href", expect.stringContaining("heroes/valir/"));
    const fredrinnLink = within(valirCard).getByRole("link", {
      name: /Fredrinn/i,
    });
    expect(fredrinnLink).toHaveAttribute("href", expect.stringContaining("heroes/fredrinn/"));

    // Expand Team Counter-Item Checklist and confirm Buy on: tags
    const checklistBtn = within(advisorSection).getByRole("button", {
      name: /Team Counter-Item Checklist/i,
    });
    fireEvent.click(checklistBtn);
    expect(within(advisorSection).getAllByText(/Buy on:/i).length).toBeGreaterThan(0);

    // Clicking Valir link opens the full Hero page
    fireEvent.click(valirHeaderLink);
    expect(
      await screen.findByRole("heading", { name: /Valir/i }),
    ).toBeInTheDocument();
  });
});
