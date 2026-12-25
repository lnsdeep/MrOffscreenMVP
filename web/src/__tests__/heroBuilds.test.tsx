import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HeroBuildsSection } from "../components/HeroBuildsSection";
import type { HeroBuildsBundle } from "../data/types";

const SAMPLE_BUILDS: HeroBuildsBundle = {
  source: "mlbbcore",
  source_url: "https://mlbbcore.com",
  day: "2026-12-22",
  updated_at: "2026-12-22T02:11:06.783Z",
  is_stale_vs_patch: false,
  items: {
    "3005": {
      id: 3005,
      name: "Windtalker",
      gold: 1880,
      tier: "completed",
      cat: "Attack",
      icon: "assets/reference/equip/3005.png",
      icon_url: "https://cdn.example/3005.png",
      stats: "+40% Attack Speed",
      passive: "Typhoon passive",
      status: "exact_id",
    },
    "10001": {
      id: 10001,
      name: "Lantern of Hope",
      gold: null,
      tier: "exclusive",
      cat: "",
      icon: "",
      icon_url: "https://cdn.example/10001.png",
      stats: "",
      passive: "",
      status: "hero_exclusive",
    },
  },
  emblems: {
    "20012": {
      id: 20012,
      name: "Marksman",
      attr: "+15% Attack Speed",
      icon: "assets/reference/emblems/20012.png",
      icon_url: "https://cdn.example/20012.png",
    },
  },
  talents: {
    t1_fatal: {
      id: "t1_fatal",
      name: "Fatal",
      tier: 1,
      desc: "Gain 5% Crit Chance.",
      icon_url: "https://cdn.example/fatal.png",
    },
  },
  spells: {
    "20030": {
      id: 20030,
      name: "Inspire",
      cd: 75,
      desc: "Attack speed burst.",
      icon: "assets/reference/spells/20030.png",
      icon_url: "https://cdn.example/20030.png",
    },
  },
  heroes: {
    "26": {
      exp: {
        glory: [[0.2, 0.55, 20030, 20012, ["t1_fatal"], [3005]]],
      },
      roam: {
        all: [[0.3, 0.52, 20030, 20012, ["t1_fatal"], [10001]]],
      },
    },
  },
};

describe("HeroBuildsSection", () => {
  it("renders mapped official item gold, emblem, spell, talent, and 3rd-party provenance badge", () => {
    render(
      <HeroBuildsSection
        heroId={26}
        heroName="Chou"
        preferredLane="exp"
        rankTier="glory"
        rankLabel="Mythical Glory+"
        builds={SAMPLE_BUILDS}
        loading={false}
        error={null}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByText(/MLBB Core \(3rd-Party\)/i)).toBeInTheDocument();
    expect(screen.getByText("2026-12-22")).toBeInTheDocument();
    expect(screen.getAllByText("1,880g").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Inspire").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("75s")).toBeInTheDocument();
    expect(screen.getByText("Marksman")).toBeInTheDocument();
    expect(screen.getByAltText("Fatal")).toBeInTheDocument();
    expect(screen.getByText(/Core Build #1/i)).toBeInTheDocument();
    expect(screen.getByText(/1 core items/i)).toBeInTheDocument();

    // Customize in Build Lab link
    expect(screen.getByRole("link", { name: /Customize in Build Lab/i })).toBeInTheDocument();

    // Open official item popover
    fireEvent.click(screen.getByRole("button", { name: "Inspect item Windtalker" }));
    expect(screen.getByText("Typhoon passive")).toBeInTheDocument();

    // Switch lane to Roam -> falls back to 'all' and shows hero_exclusive Lantern of Hope
    fireEvent.click(screen.getByRole("button", { name: /Roam/i }));
    expect(screen.getByText(/All Ranks/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Inspect item Lantern of Hope" }));
    expect(screen.getByText("Hero-exclusive")).toBeInTheDocument();
  });

  it("shows empty state for a hero without a published build snapshot", () => {
    render(
      <HeroBuildsSection
        heroId={134}
        heroName="Dori"
        rankTier="glory"
        rankLabel="Mythical Glory+"
        builds={SAMPLE_BUILDS}
        loading={false}
        error={null}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/No measured build snapshot published yet for Dori/i),
    ).toBeInTheDocument();
  });

  it("renders mlbbhub full 6-item builds, CORE badges, talent icons, and situational flex swaps with replace/trigger", () => {
    const withFull: HeroBuildsBundle = {
      ...SAMPLE_BUILDS,
      items: {
        ...SAMPLE_BUILDS.items,
        "3001": {
          id: 3001,
          name: "Malefic Roar",
          gold: 2060,
          tier: "completed",
          cat: "Attack",
          icon: "assets/reference/equip/3001.png",
          icon_url: "https://cdn.example/3001.png",
          stats: "+60 Extra Physical Attack",
          passive: "Armor Buster",
          status: "exact_id",
        },
      },
      full_builds: {
        source: "mlbbhub",
        source_url: "https://mlbbhub.com",
        patch: "2.2.38a",
        day: "2026-12-26",
        heroes: {
          "1": [
            {
              slot: 1,
              name: "Gold Lane Crit Default",
              role: "Gold",
              items: [3005, 3005, 3005, 3005, 3005, 3005],
              core: [3005],
              spell_id: 20030,
              blessing: "",
              emblem_id: 20012,
              talents: ["t1_fatal"],
              flex: [
                {
                  item_id: 3001,
                  replace_id: 3005,
                  trigger: "Use against heavy armor tanks.",
                },
              ],
            },
          ],
        },
      },
    };

    render(
      <HeroBuildsSection
        heroId={1}
        heroName="Miya"
        preferredLane="gold"
        rankTier="glory"
        rankLabel="Mythical Glory+"
        builds={withFull}
        loading={false}
        error={null}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByText(/MLBB Hub · Patch 2.2.38a/i)).toBeInTheDocument();
    expect(screen.getByText("Recommended Battle Spell")).toBeInTheDocument();
    expect(screen.getByText(/Recommended Emblem & Talent Setup/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Gold Lane Crit Default/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/\(6 items\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Show Item Details/i }));
    expect(screen.getAllByText("Typhoon passive").length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /Hide Item Details/i }));
    expect(screen.getByText(/Optional Situational Swaps \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText("Malefic Roar")).toBeInTheDocument();
    expect(screen.getByText(/Replaces Windtalker/i)).toBeInTheDocument();
    expect(screen.getByText(/Use against heavy armor tanks/i)).toBeInTheDocument();
    expect(screen.getByAltText("Fatal")).toBeInTheDocument();
  });

  it("attaches boot blessings to Movement boots instead of Battle Spell and never renders JSON", () => {
    const withBlessing: HeroBuildsBundle = {
      ...SAMPLE_BUILDS,
      items: {
        ...SAMPLE_BUILDS.items,
        "2302": {
          id: 2302,
          name: "Tough Boots",
          gold: 700,
          tier: "completed",
          cat: "Movement",
          icon: "assets/reference/equip/2302.png",
          icon_url: "https://cdn.example/2302.png",
          stats: "+40 Movement Speed",
          passive: "Fortitude",
          status: "exact_id",
        },
      },
      full_builds: {
        source: "mlbbhub",
        source_url: "https://mlbbhub.com",
        patch: "2.2.38a",
        day: "2026-12-26",
        heroes: {
          "6": [
            {
              slot: 1,
              name: "Roam Tank",
              role: "Roam",
              items: [2302, 3005, 3005, 3005, 3005, 3005],
              core: [2302],
              spell_id: 20030,
              blessing: "{'slug': 'conceal', 'name': 'Conceal'}",
              emblem_id: 20012,
              talents: ["t1_fatal"],
              flex: [
                {
                  kind: "blessing",
                  name: "Encourage",
                  replace_name: "Conceal",
                  trigger: "Swap when grouping early for teamwide stats.",
                },
              ],
            },
          ],
        },
      },
    };

    render(
      <HeroBuildsSection
        heroId={6}
        heroName="Tigreal"
        preferredLane="roam"
        rankTier="glory"
        rankLabel="Mythical Glory+"
        builds={withBlessing}
        loading={false}
        error={null}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.queryByText(/slug/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Blessing:\s*\{/i)).not.toBeInTheDocument();
    expect(screen.getByText("Roam · Conceal")).toBeInTheDocument();
    expect(screen.getByText("Encourage")).toBeInTheDocument();
    expect(screen.getByText(/Replaces Conceal/i)).toBeInTheDocument();
    expect(screen.getByText(/Swap when grouping early/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Inspect item Tough Boots" }));
    expect(screen.getByText(/Recommended Roam Blessing: Conceal/i)).toBeInTheDocument();
  });
});
