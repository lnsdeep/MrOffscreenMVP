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
    expect(screen.getAllByText("1,880g").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Inspire").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("75s")).toBeInTheDocument();
    expect(screen.getByText("Marksman")).toBeInTheDocument();
    expect(screen.getByText("Recommended Battle Spells")).toBeInTheDocument();
    expect(screen.getByText(/Recommended Emblem & Talent Setups/i)).toBeInTheDocument();
    expect(screen.getAllByAltText("Fatal").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Core Build #1/i)).toBeInTheDocument();
    expect(screen.getByText(/1 core items/i)).toBeInTheDocument();

    // Expand inline item details
    fireEvent.click(screen.getByRole("button", { name: /Show Item Details/i }));
    expect(screen.getByText("Typhoon passive")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Hide Item Details/i }));

    // Customize in Build Lab link
    expect(screen.getByRole("link", { name: /Customize in Build Lab/i })).toBeInTheDocument();

    // Open official item popover
    fireEvent.click(screen.getByRole("button", { name: "Inspect item Windtalker" }));
    expect(screen.getByText("Typhoon passive")).toBeInTheDocument();

    // Switch lane to Roam -> falls back to 'all' and shows hero_exclusive Lantern of Hope
    fireEvent.click(screen.getByRole("button", { name: /Roam/i }));
    expect(screen.getByText(/All Ranks/i)).toBeInTheDocument();
    expect(screen.getByText("Passive")).toBeInTheDocument();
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
});
