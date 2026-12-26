import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import heroBuildsJson from "../../../data/web/hero_builds.min.json";
import heroDetailsJson from "../../../data/web/hero_details.min.json";
import heroesJson from "../../../data/web/heroes.min.json";
import manifestJson from "../../../data/web/manifest.min.json";
import matricesJson from "../../../data/web/matrices.min.json";
import tierListsJson from "../../../data/web/tier_lists.min.json";
import App from "../App";
import { resetHeroBuildsCache, resetHeroDetailsCache } from "../data/loader";
import type {
  BootBundle,
  HeroDetailsBundle,
  HeroesBundle,
  ManifestData,
  MatricesBundle,
  TierListsBundle,
} from "../data/types";
import { formatSkillDescription } from "../views/HeroesView";

function loadRealBundle(): BootBundle {
  return {
    manifest: manifestJson as unknown as ManifestData,
    heroes: heroesJson as unknown as HeroesBundle,
    tierLists: tierListsJson as unknown as TierListsBundle,
    matrices: matricesJson as unknown as MatricesBundle,
  };
}

function getRealHeroDetails(): HeroDetailsBundle {
  return heroDetailsJson as unknown as HeroDetailsBundle;
}

describe("Batch 5 Tab 3 #/heroes Hero & Matchup Explorer", () => {
  const bundle = loadRealBundle();
  const realDetails = getRealHeroDetails();

  beforeEach(() => {
    window.localStorage.clear();
    window.location.hash = "#/heroes";
    resetHeroDetailsCache();
    resetHeroBuildsCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetHeroDetailsCache();
    resetHeroBuildsCache();
  });

  it("renders all 133 heroes with squarehead->head fallback and does NOT fetch hero_details.min.json on mount", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<App initialBundle={bundle} dataBasePath="./data/web" />);

    expect(
      screen.getByRole("heading", { name: /Hero & Matchup Explorer/i }),
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    const grid = screen.getByRole("region", { name: "133-Hero Grid" });
    const heroButtons = within(grid).getAllByRole("link");
    expect(heroButtons).toHaveLength(bundle.manifest.hero_count);

    // Miya (id=1) uses squarehead when present, falling back to head
    const miyaBtn = within(grid).getByRole("link", { name: /Miya/i });
    const miyaImg = within(miyaBtn).getByRole("img") as HTMLImageElement;
    const miyaExpected =
      bundle.heroes["1"].images.squarehead ?? bundle.heroes["1"].images.head;
    expect(miyaImg.getAttribute("src")).toBe(`./${miyaExpected}`);

    // Obsidia (id=130) lacks squarehead and falls back to head
    const obsidiaBtn = within(grid).getByRole("link", { name: /Obsidia/i });
    const obsidiaImg = within(obsidiaBtn).getByRole("img") as HTMLImageElement;
    expect(obsidiaImg.getAttribute("src")).toBe(`./${bundle.heroes["130"].images.head}`);
  });

  it("filters by search, role select, and lane chips, and supports Reset Filters", () => {
    render(<App initialBundle={bundle} dataBasePath="./data/web" />);

    const searchInput = screen.getByLabelText("Search heroes in explorer");
    fireEvent.change(searchInput, { target: { value: "Beatrix" } });

    const grid = screen.getByRole("region", { name: "133-Hero Grid" });
    expect(within(grid).getAllByRole("link")).toHaveLength(1);
    expect(within(grid).getByText("Beatrix")).toBeInTheDocument();

    // Filter by incompatible role to trigger zero-match empty state
    const roleSelect = screen.getByLabelText(
      "Filter by role",
    ) as HTMLSelectElement;
    fireEvent.change(roleSelect, { target: { value: "Tank" } });

    expect(screen.getByText(/No heroes match/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset Filters" }));

    expect(within(grid).getAllByRole("link")).toHaveLength(bundle.manifest.hero_count);

    // Lane chip filter (Gold Lane)
    const laneGroup = screen.getByRole("group", { name: "Filter by lane" });
    fireEvent.click(within(laneGroup).getByRole("button", { name: "Gold" }));
    const goldCount = within(grid).getAllByRole("link").length;
    expect(goldCount).toBeGreaterThan(5);
    expect(goldCount).toBeLessThan(bundle.manifest.hero_count);
    expect(within(grid).getByText("Miya")).toBeInTheDocument();
  });

  it("renders eager header, Match Presence, Kit Ratings, Top 10 matchups immediately while lazy-loading hero_details with skeleton, retry, caching, and navigation", async () => {
    let rejectFirstAttempt: ((reason?: unknown) => void) | null = null;
    let resolveSecondAttempt: ((res: Response) => void) | null = null;
    let detailsCallCount = 0;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input) => {
        const url = String(input);
        if (url.endsWith("hero_builds.min.json")) {
          return Promise.resolve(
            new Response(JSON.stringify(heroBuildsJson), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
          );
        }
        detailsCallCount += 1;
        if (detailsCallCount === 1) {
          return new Promise<Response>((_resolve, reject) => {
            rejectFirstAttempt = reject;
          });
        }
        return new Promise<Response>((resolve) => {
          resolveSecondAttempt = resolve;
        });
      });

    render(<App initialBundle={bundle} dataBasePath="./data/web" />);
    expect(fetchSpy).not.toHaveBeenCalled();

    const grid = screen.getByRole("region", { name: "133-Hero Grid" });
    // Click Miya (id=1) — triggers lazy hero_details + hero_builds fetches
    fireEvent.click(within(grid).getByRole("link", { name: /Miya/i }));

    expect(detailsCallCount).toBe(1);
    expect(fetchSpy).toHaveBeenCalledWith("./data/web/hero_details.min.json");
    expect(fetchSpy).toHaveBeenCalledWith("./data/web/hero_builds.min.json");

    // Eager detail sections render immediately inside Radix Dialog while details are pending
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Miya" })).toBeInTheDocument();
    expect(within(dialog).getByText("Match Pres.")).toBeInTheDocument();
    expect(within(dialog).getByText("Kit Ratings")).toBeInTheDocument();
    expect(within(dialog).getByText("Durability")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Loading hero kit details")).toHaveAttribute(
      "aria-busy",
      "true",
    );

    // Detail header avatar uses head (not squarehead)
    const miyaHeaderImg = within(dialog).getByAltText("Miya") as HTMLImageElement;
    expect(miyaHeaderImg.getAttribute("src")).toBe(`./${bundle.heroes["1"].images.head}`);

    // Top 10 Matchups (Counters, Countered By, Best Synergies) + ProvenanceBadge
    expect(within(dialog).getAllByText(/Official GMS|Kit Model Est\./).length).toBeGreaterThan(0);

    const counteredByTab = within(dialog).getByRole("tab", { name: "Countered By" });
    fireEvent.mouseDown(counteredByTab);
    fireEvent.click(counteredByTab);
    expect(within(dialog).getAllByText(/Official GMS|Kit Model Est\./).length).toBeGreaterThan(0);

    const synergiesTab = within(dialog).getByRole("tab", { name: "Best Synergies" });
    fireEvent.mouseDown(synergiesTab);
    fireEvent.click(synergiesTab);
    expect(within(dialog).getAllByText(/Official GMS|Kit Model Est\./).length).toBeGreaterThan(0);

    // Reject first fetch -> non-blocking Retry banner appears while eager sections remain visible
    await act(async () => {
      rejectFirstAttempt?.(new Error("Network offline"));
    });

    const retryBtn = await within(dialog).findByRole("button", { name: "Retry" });
    expect(within(dialog).getByText("Kit Ratings")).toBeInTheDocument();

    // Retry triggers second hero_details fetch; while pending, skeleton shimmer is busy
    fireEvent.click(retryBtn);
    expect(detailsCallCount).toBe(2);
    expect(within(dialog).getByLabelText("Loading hero kit details")).toHaveAttribute(
      "aria-busy",
      "true",
    );

    // Resolve hero_details.min.json
    await act(async () => {
      resolveSecondAttempt?.(
        new Response(JSON.stringify(realDetails), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    await waitFor(() => {
      expect(within(dialog).getByText("Lore")).toBeInTheDocument();
    });
    expect(within(dialog).getByText("Moon Blessing")).toBeInTheDocument();
    expect(within(dialog).getByText("Official Hero Relations")).toBeInTheDocument();

    // Skill Combos section visibility must match live hero_details data (empty -> hidden, populated -> shown)
    const miyaCombos = realDetails["1"]?.combos ?? [];
    if (miyaCombos.length > 0) {
      expect(within(dialog).getByText("Skill Combos")).toBeInTheDocument();
    } else {
      expect(within(dialog).queryByText("Skill Combos")).not.toBeInTheDocument();
    }

    // Clicking a target hero in Matchups or Relations navigates to that hero without re-fetching
    const countersTab = within(dialog).getByRole("tab", { name: "Counters" });
    fireEvent.mouseDown(countersTab);
    fireEvent.click(countersTab);

    const matchupsSection = within(dialog).getByRole("region", {
      name: "Top Matchups",
    });
    const firstMatchupBtn = within(matchupsSection)
      .getAllByRole("link")
      .find((b) => b.textContent?.includes("1."));
    expect(firstMatchupBtn).toBeDefined();
    fireEvent.click(firstMatchupBtn as HTMLAnchorElement);

    expect(detailsCallCount).toBe(2); // Cached in memory!
    expect(fetchSpy).toHaveBeenCalledTimes(3); // 2 hero_details + 1 hero_builds (cached!)
    expect(
      within(screen.getByRole("dialog")).getByRole("heading", { level: 2 }),
    ).not.toHaveTextContent("Miya");
  });

  it("handles multi-form skills (Beatrix 20 skills), safe <font> & stat token formatting (Balmond), and renders Skill Combos when combos.length > 0", async () => {
    const detailsWithCombo: HeroDetailsBundle = {
      ...realDetails,
      "2": {
        ...realDetails["2"],
        combos: [
          {
            combo_id: "balmond-engage",
            title: "Axe Spin Execute",
            desc: "Gap-close with Soul Lock, spin with Cyclone Sweep, finish with Lethal Counter.",
            skill_ids: ["13430", "13420"],
            steps: [
              {
                id: "13430",
                name: "Soul Lock",
                icon_url: "https://cdn.example/s1.png",
                label: "S1",
              },
              {
                id: "13420",
                name: "Cyclone Sweep",
                icon_url: "https://cdn.example/s2.png",
                label: "S2",
              },
            ],
          },
        ],
      },
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(detailsWithCombo), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<App initialBundle={bundle} dataBasePath="./data/web" />);
    const grid = screen.getByRole("region", { name: "133-Hero Grid" });

    // Open Balmond (id=2) — verify stat tokens & combos.length > 0
    fireEvent.click(within(grid).getByRole("link", { name: /Balmond/i }));
    const dialog = screen.getByRole("dialog");

    await waitFor(() => {
      expect(within(dialog).getByText("Bloodthirst")).toBeInTheDocument();
    });

    // <font color="..."> stripped and <1005> mapped to Max HP without mangling
    expect(
      within(dialog).getByText(/Balmond recovers 5% Max HP upon killing/i),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/<font/i)).not.toBeInTheDocument();

    // Skill Combos rendered with mapped skill labels/icons instead of raw IDs
    expect(within(dialog).getByText("Skill Combos")).toBeInTheDocument();
    expect(within(dialog).getByText("Axe Spin Execute")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Soul Lock")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Cyclone Sweep")).toBeInTheDocument();
    expect(within(dialog).queryByText("13430")).not.toBeInTheDocument();

    // Close with Escape
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // Open Beatrix (id=105) — 20 skills across 4 forms
    fireEvent.click(within(grid).getByRole("link", { name: /Beatrix/i }));
    const beatrixDialog = screen.getByRole("dialog");

    await waitFor(() => {
      expect(within(beatrixDialog).getByText("Skills (20)")).toBeInTheDocument();
    });
    expect(
      within(beatrixDialog).getByRole("tab", { name: "F1 · Passive" }),
    ).toBeInTheDocument();
    expect(
      within(beatrixDialog).getByRole("tab", { name: "F4 · S4" }),
    ).toBeInTheDocument();
  });

  it("supports [+ Add to Draft] popover from Explorer detail header and navigates to #/draft", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(realDetails), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<App initialBundle={bundle} dataBasePath="./data/web" />);
    const grid = screen.getByRole("region", { name: "133-Hero Grid" });
    fireEvent.click(within(grid).getByRole("link", { name: /Masha/i }));

    const dialog = screen.getByRole("dialog");
    const addBtn = within(dialog).getByRole("button", {
      name: "Add Masha to draft",
    });
    expect(within(addBtn).getByText("Add to Draft")).toBeInTheDocument();

    fireEvent.click(addBtn);
    fireEvent.click(
      screen.getByRole("button", { name: /Blue Pick \(Ally\)/i }),
    );

    const saved = JSON.parse(
      window.localStorage.getItem("mlbb_draftlab_draft_v1") ?? "{}",
    );
    expect(saved.allyIds).toContain(88);

    fireEvent.click(screen.getByRole("button", { name: /Open Draft/i }));
    expect(window.location.pathname).toMatch(/\/draft\/$/);
    expect(
      screen.getByRole("heading", { name: /5v5 Draft Room/i }),
    ).toBeInTheDocument();
  });

  it("renders a single sticky split pane on desktop >= 1024px and closes on Escape", async () => {
    const matchMediaMock = vi.fn((query: string) => ({
      matches: query.includes("1024px"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", matchMediaMock);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(realDetails), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<App initialBundle={bundle} dataBasePath="./data/web" />);
    const grid = screen.getByRole("region", { name: "133-Hero Grid" });
    fireEvent.click(within(grid).getByRole("link", { name: /Miya/i }));

    // Split pane rendered as <aside>, no Radix <dialog> mounted simultaneously
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const aside = screen.getByRole("complementary", {
      name: "Miya detail panel",
    });
    expect(aside).toBeInTheDocument();
    await waitFor(() => {
      expect(within(aside).getByText("Moon Blessing")).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("complementary", { name: "Miya detail panel" }),
    ).not.toBeInTheDocument();
  });

  it("formatSkillDescription strips font tags cleanly while preserving stat readability", () => {
    const raw =
      'Deals 150<font color="fba51f"> (+60% Attack)</font> <font color="26e407"><1005></font> and <Num3>.';
    expect(formatSkillDescription(raw)).toBe(
      "Deals 150 (+60% Attack) Max HP and <Num3>.",
    );
  });
});
