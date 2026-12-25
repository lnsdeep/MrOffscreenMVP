import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  Check,
  Copy,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HeroAvatar } from "../components/HeroAvatar";
import { RefIcon } from "../components/HeroBuildsSection";
import { filterAndRankHeroes } from "../data/heroSearch";
import { getLaneLabel, LANE_ORDER, normalizeLaneSlug } from "../data/lanes";
import { loadHeroBuilds, loadReferenceCatalog } from "../data/loader";
import type {
  BootBundle,
  HeroBuildsBundle,
  HeroRecord,
  LaneSlug,
  ReferenceCatalogBundle,
  ReferenceItem,
} from "../data/types";
import {
  aggregateBuildStats,
  EMPTY_CUSTOM_BUILD,
  parseBuildQuery,
  serializeBuildQuery,
  type CustomBuildState,
} from "../engine/buildStats";

interface BuildLabViewProps {
  bundle: BootBundle;
  rankTier: string;
  dataBasePath: string;
  appBasePath: string;
  initialSearch?: string;
  onOpenArmory: () => void;
}

const EQUIP_CATS = ["all", "Attack", "Magic", "Defense", "Movement", "Jungle", "Roam"] as const;

export function BuildLabView({
  bundle,
  rankTier,
  dataBasePath,
  appBasePath,
  initialSearch = "",
  onOpenArmory,
}: BuildLabViewProps) {
  const [catalog, setCatalog] = useState<ReferenceCatalogBundle | null>(null);
  const [builds, setBuilds] = useState<HeroBuildsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [state, setState] = useState<CustomBuildState>(() => {
    const search =
      initialSearch || (typeof window !== "undefined" ? window.location.search : "");
    return parseBuildQuery(search, bundle.heroes, null);
  });

  const [heroPickerOpen, setHeroPickerOpen] = useState(false);
  const [heroQuery, setHeroQuery] = useState("");
  const [itemSlotIdx, setItemSlotIdx] = useState<number | null>(null);
  const [itemQuery, setItemQuery] = useState("");
  const [itemCat, setItemCat] = useState<string>("all");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      loadReferenceCatalog(dataBasePath),
      loadHeroBuilds(dataBasePath).catch(() => null),
    ])
      .then(([cat, bld]) => {
        if (cancelled) return;
        setCatalog(cat);
        setBuilds(bld);
        // Re-validate initial URL query strictly against loaded catalog
        const search =
          initialSearch || (typeof window !== "undefined" ? window.location.search : "");
        if (search) {
          setState(parseBuildQuery(search, bundle.heroes, cat));
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load catalog");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dataBasePath, retryTick, initialSearch, bundle.heroes]);

  // Keep browser URL synced with shareable query parameters
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = serializeBuildQuery(state);
    const nextUrl = `${window.location.pathname}${q}`;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [state]);

  const itemById = useMemo(() => {
    const map = new Map<number, ReferenceItem>();
    for (const it of catalog?.items ?? []) map.set(it.id, it);
    return map;
  }, [catalog]);

  const emblemById = useMemo(() => {
    const map = new Map<number, ReferenceCatalogBundle["emblems"][number]>();
    for (const em of catalog?.emblems ?? []) map.set(em.id, em);
    return map;
  }, [catalog]);

  const talentById = useMemo(() => {
    const map = new Map<string, ReferenceCatalogBundle["talents"][number]>();
    for (const t of catalog?.talents ?? []) map.set(t.id, t);
    return map;
  }, [catalog]);

  const selectedHero: HeroRecord | undefined =
    state.heroId !== null ? bundle.heroes[String(state.heroId)] : undefined;
  const selectedItems = state.itemIds.map((id) => (id !== null ? itemById.get(id) : undefined));
  const selectedEmblem = state.emblemId !== null ? emblemById.get(state.emblemId) : undefined;
  const selectedTalents = state.talentIds.map((tid) =>
    tid !== null ? talentById.get(tid) : undefined,
  );
  const selectedSpell = useMemo(
    () => (catalog?.spells ?? []).find((s) => s.id === state.spellId),
    [catalog, state.spellId],
  );

  const stats = useMemo(
    () =>
      aggregateBuildStats({
        items: selectedItems,
        emblem: selectedEmblem,
        talents: selectedTalents,
      }),
    [selectedItems, selectedEmblem, selectedTalents],
  );

  const fullPresets = useMemo(() => {
    if (!builds?.full_builds || !selectedHero) return [];
    return builds.full_builds.heroes[String(selectedHero.id)] ?? [];
  }, [builds, selectedHero]);

  const applyFullPreset = (fb: NonNullable<HeroBuildsBundle["full_builds"]>["heroes"][string][number]) => {
    const items: (number | null)[] = [null, null, null, null, null, null];
    for (let i = 0; i < 6; i += 1) {
      const id = fb.items[i];
      items[i] = typeof id === "number" && itemById.has(id) ? id : null;
    }
    const roleLane = (fb.role || "").trim().toLowerCase();
    const mappedLane = ["exp", "mid", "roam", "jungle", "gold"].includes(roleLane)
      ? (roleLane as LaneSlug)
      : state.lane;
    setState((prev) => ({
      ...prev,
      lane: mappedLane,
      spellId: fb.spell_id ?? prev.spellId,
      emblemId: fb.emblem_id ?? prev.emblemId,
      talentIds: [
        fb.talents[0] ?? null,
        fb.talents[1] ?? null,
        fb.talents[2] ?? null,
      ],
      itemIds: items,
    }));
  };

  const heroPresets = useMemo(() => {
    if (!builds || !selectedHero) return [];
    const entry = builds.heroes[String(selectedHero.id)];
    if (!entry) return [];
    const laneKey =
      state.lane && entry[state.lane]
        ? state.lane
        : normalizeLaneSlug(selectedHero.primary_lane) && entry[normalizeLaneSlug(selectedHero.primary_lane)!]
          ? normalizeLaneSlug(selectedHero.primary_lane)!
          : Object.keys(entry)[0];
    if (!laneKey) return [];
    const rankMap = entry[laneKey];
    const rankKey = rankMap[rankTier]?.length ? rankTier : rankMap.all?.length ? "all" : Object.keys(rankMap)[0];
    if (!rankKey) return [];
    return (rankMap[rankKey] ?? []).slice(0, 3).map((tuple, idx) => ({
      idx,
      lane: laneKey as LaneSlug,
      tuple,
    }));
  }, [builds, selectedHero, state.lane, rankTier]);

  const heroChoices = useMemo(() => {
    const all = Object.values(bundle.heroes).sort((a, b) => a.name.localeCompare(b.name));
    return filterAndRankHeroes(all, (h) => h, heroQuery, { activeLane: "all" });
  }, [bundle.heroes, heroQuery]);

  const itemChoices = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    return (catalog?.items ?? []).filter((it) => {
      if (itemCat !== "all" && it.cat !== itemCat) return false;
      if (q && !`${it.name} ${it.stats} ${it.passive}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, itemQuery, itemCat]);

  const talentsByTier = useMemo(() => {
    const map: Record<1 | 2 | 3, ReferenceCatalogBundle["talents"]> = {
      1: [],
      2: [],
      3: [],
    };
    for (const t of catalog?.talents ?? []) {
      if (t.tier === 1 || t.tier === 2 || t.tier === 3) {
        map[t.tier].push(t);
      }
    }
    return map;
  }, [catalog]);

  const handleCopyShareUrl = async () => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}${window.location.pathname}${serializeBuildQuery(state)}`
        : "";
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const applyPreset = (lane: LaneSlug, tuple: HeroBuildsBundle["heroes"][string][string][string][number]) => {
    const items: (number | null)[] = [null, null, null, null, null, null];
    for (let i = 0; i < 6; i += 1) {
      const id = tuple[5]?.[i];
      items[i] = typeof id === "number" && itemById.has(id) ? id : null;
    }
    setState((prev) => ({
      ...prev,
      lane,
      spellId: tuple[2] ?? null,
      emblemId: tuple[3] ?? null,
      talentIds: [
        tuple[4]?.[0] ?? null,
        tuple[4]?.[1] ?? null,
        tuple[4]?.[2] ?? null,
      ],
      itemIds: items,
    }));
  };

  const statCards: Array<{ label: string; value: string; accent?: string }> = [
    { label: "Total Gold", value: `${stats.totalGold.toLocaleString("en-US")}g`, accent: "text-[#FBBF24]" },
    {
      label: `CDR (cap ${stats.cdrCapPct}%)`,
      value: `${stats.cdrEffectivePct}%${stats.cdrOverCap ? ` (${stats.cdrPct}% raw!)` : ""}`,
      accent: stats.cdrOverCap ? "text-[#FB7185]" : "text-[#38BDF8]",
    },
    { label: "Physical Attack", value: `+${stats.physicalAttack}` },
    { label: "Magic Power", value: `+${stats.magicPower}` },
    { label: "Adaptive Attack", value: `+${stats.adaptiveAttack}` },
    { label: "Attack Speed", value: `+${stats.attackSpeedPct}%` },
    {
      label: "Crit Chance (cap 100%)",
      value: `${stats.critChancePct}%${stats.critOverCap ? " (over cap!)" : ""}`,
      accent: stats.critOverCap ? "text-[#FB7185]" : "text-[#F8FAFC]",
    },
    { label: "Crit Damage", value: `+${stats.critDamagePct}%` },
    { label: "Phys / Magic Pen", value: `+${stats.physicalPenFlat} / +${stats.magicPenFlat}` },
    { label: "Adaptive Pen", value: `+${stats.adaptivePenFlat}` },
    { label: "Max HP", value: `+${stats.maxHp}` },
    { label: "Mana", value: `+${stats.mana}` },
    { label: "Phys / Magic Def", value: `+${stats.physicalDefense} / +${stats.magicDefense}` },
    { label: "Lifesteal / Vamp / Hyb", value: `+${stats.lifestealPct}% / +${stats.spellVampPct}% / +${stats.hybridLifestealPct}%` },
    { label: "Move Speed (flat / %)", value: `+${stats.moveSpeedFlat} / +${stats.moveSpeedPct}%` },
    { label: "HP / Mana Regen", value: `+${stats.hpRegen} / +${stats.manaRegen}` },
    { label: "Slow Reduction", value: `+${stats.slowReductionPct}%` },
    { label: "Healing Effect", value: `+${stats.healingEffectPct}%` },
  ].filter(
    (card) =>
      card.label === "Total Gold" ||
      card.label.startsWith("CDR") ||
      !card.value.match(/^\+0%?(\s*\/\s*\+0%?)*$/),
  );

  return (
    <div className="space-y-3">
      {/* Header */}
      <section className="space-y-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-[#F8FAFC]">
              <SlidersHorizontal className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <span>Custom Build Lab</span>
            </h1>
            <p className="text-[11px] text-[#94A3B8]">
              Combine 6 items, spell &amp; emblem setup to inspect bonus stats and share via URL.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={`${appBasePath}armory/items/`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenArmory();
              }}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 text-xs font-semibold text-[#CBD5E1] hover:border-[#38BDF8]"
            >
              Armory
            </a>
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-3 text-xs font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Share Link</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setState({ ...EMPTY_CUSTOM_BUILD, itemIds: [null, null, null, null, null, null], talentIds: [null, null, null] })}
              aria-label="Reset custom build"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] hover:border-[#FB7185] hover:text-[#FDA4AF]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {loading && (
        <div aria-busy="true" className="h-48 animate-pulse rounded-xl bg-[#131A2A]" />
      )}

      {!loading && error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FB7185]/40 bg-[#881337]/20 p-3 text-xs text-[#FDA4AF]">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Failed to load Build Lab catalog: {error}</span>
          </span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#131A2A] px-3 font-semibold text-[#38BDF8]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && catalog && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* Builder Controls */}
          <div className="space-y-3">
            {/* Hero + Lane + Presets */}
            <section className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHeroQuery("");
                    setHeroPickerOpen(true);
                  }}
                  className="flex min-h-[52px] flex-1 items-center gap-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] px-3 text-left hover:border-[#38BDF8]"
                >
                  {selectedHero ? (
                    <>
                      <HeroAvatar
                        hero={selectedHero}
                        preferredKind="squarehead"
                        sizeClass="h-9 w-9"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-[#F8FAFC]">
                          {selectedHero.name}
                        </div>
                        <div className="truncate text-[11px] text-[#94A3B8]">
                          {selectedHero.roles.join(" / ")} · Tap to change hero
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <Plus className="h-5 w-5 text-[#38BDF8]" aria-hidden="true" />
                      <span className="text-sm font-semibold text-[#CBD5E1]">
                        Select Hero (optional)
                      </span>
                    </>
                  )}
                </button>

                <select
                  aria-label="Build lane"
                  value={state.lane ?? ""}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      lane: (e.target.value || null) as LaneSlug | null,
                    }))
                  }
                  className="min-h-[52px] rounded-xl border border-[#2A3650] bg-[#0B0F19] px-3 text-xs sm:text-sm font-medium text-[#F8FAFC]"
                >
                  <option value="">Any Lane</option>
                  {LANE_ORDER.map((l) => (
                    <option key={l} value={l}>
                      {getLaneLabel(l, false)}
                    </option>
                  ))}
                </select>
              </div>

              {(fullPresets.length > 0 || heroPresets.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#94A3B8]">
                    Load Preset:
                  </span>
                  {fullPresets.map((fb, idx) => (
                    <button
                      key={`full-${fb.slot}-${idx}`}
                      type="button"
                      onClick={() => applyFullPreset(fb)}
                      className="min-h-[38px] rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-2.5 text-[11px] font-semibold text-[#BAE6FD] hover:border-[#38BDF8]"
                    >
                      {fb.name || `Full #${idx + 1}`} (6 items)
                    </button>
                  ))}
                  {fullPresets.length === 0 &&
                    heroPresets.map(({ idx, lane, tuple }) => (
                      <button
                        key={`${lane}-${idx}`}
                        type="button"
                        onClick={() => applyPreset(lane, tuple)}
                        className="min-h-[38px] rounded-lg border border-[#FBBF24]/40 bg-[#78350F]/25 px-2.5 text-[11px] font-semibold text-[#FEF3C7] hover:border-[#FBBF24]"
                      >
                        Core #{idx + 1} ({tuple[5]?.length ?? 0} items · WR{" "}
                        {(tuple[1] * 100).toFixed(1)}%)
                      </button>
                    ))}
                </div>
              )}
            </section>

            {/* 6 Equipment Slots */}
            <section aria-label="Custom equipment slots" className="space-y-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wide text-[#94A3B8]">
                  Equipment Slots (6)
                </h2>
                <span className="font-mono-nums text-xs font-semibold text-[#FBBF24]">
                  {stats.totalGold.toLocaleString("en-US")}g
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {state.itemIds.map((eid, idx) => {
                  const item = eid !== null ? itemById.get(eid) : undefined;
                  return (
                    <div
                      key={idx}
                      className="flex items-center gap-1.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setItemQuery("");
                          setItemCat("all");
                          setItemSlotIdx(idx);
                        }}
                        aria-label={`Select equipment slot ${idx + 1}`}
                        className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        {item ? (
                          <>
                            <RefIcon
                              localPath={item.icon}
                              iconUrl={item.icon_url}
                              alt={item.name}
                              appBasePath={appBasePath}
                              className="h-9 w-9"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[11px] font-semibold text-[#F8FAFC]">
                                {item.name}
                              </div>
                              <div className="font-mono-nums text-[10px] text-[#FBBF24]">
                                {item.gold !== null ? `${item.gold}g` : "—"}
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-[#2A3650] text-[#94A3B8]">
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="text-[11px] font-medium text-[#94A3B8]">
                              Slot {idx + 1}
                            </span>
                          </>
                        )}
                      </button>
                      {item && (
                        <button
                          type="button"
                          aria-label={`Clear equipment slot ${idx + 1}`}
                          onClick={() =>
                            setState((prev) => {
                              const next = [...prev.itemIds];
                              next[idx] = null;
                              return { ...prev, itemIds: next };
                            })
                          }
                          className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-[#94A3B8] hover:text-[#FDA4AF]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Spell + Emblem + Talents */}
            <section className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="build-spell-select"
                  className="text-[11px] font-bold uppercase tracking-wide text-[#94A3B8]"
                >
                  Battle Spell
                </label>
                <select
                  id="build-spell-select"
                  value={state.spellId ?? ""}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      spellId: e.target.value ? Number.parseInt(e.target.value, 10) : null,
                    }))
                  }
                  className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs font-medium text-[#F8FAFC]"
                >
                  <option value="">No spell</option>
                  {catalog.spells.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} {sp.cd !== null ? `(CD ${sp.cd}s)` : ""}
                    </option>
                  ))}
                </select>
                {selectedSpell && (
                  <p className="text-[10px] leading-snug text-[#94A3B8]">
                    {selectedSpell.desc.split(/\r?\n/)[0]}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="build-emblem-select"
                  className="text-[11px] font-bold uppercase tracking-wide text-[#94A3B8]"
                >
                  Core Emblem (Lv. 60)
                </label>
                <select
                  id="build-emblem-select"
                  value={state.emblemId ?? ""}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      emblemId: e.target.value ? Number.parseInt(e.target.value, 10) : null,
                    }))
                  }
                  className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs font-medium text-[#F8FAFC]"
                >
                  <option value="">No emblem</option>
                  {catalog.emblems.map((em) => (
                    <option key={em.id} value={em.id}>
                      {em.name} (Lv.{em.level})
                    </option>
                  ))}
                </select>
                {selectedEmblem && (
                  <p className="font-mono-nums text-[10px] leading-snug text-[#38BDF8]">
                    {selectedEmblem.attr.split(/\r?\n/).join(" · ")}
                  </p>
                )}
              </div>

              {([1, 2, 3] as const).map((tierNum) => (
                <div key={tierNum} className="space-y-1">
                  <label
                    htmlFor={`build-talent-t${tierNum}`}
                    className="text-[11px] font-bold uppercase tracking-wide text-[#94A3B8]"
                  >
                    Tier {tierNum} Talent
                  </label>
                  <select
                    id={`build-talent-t${tierNum}`}
                    value={state.talentIds[tierNum - 1] ?? ""}
                    onChange={(e) =>
                      setState((prev) => {
                        const next: [string | null, string | null, string | null] = [
                          ...prev.talentIds,
                        ];
                        next[tierNum - 1] = e.target.value || null;
                        return { ...prev, talentIds: next };
                      })
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs font-medium text-[#F8FAFC]"
                  >
                    <option value="">No talent</option>
                    {talentsByTier[tierNum].map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </section>
          </div>

          {/* Live Aggregated Bonus Stats Panel */}
          <aside
            aria-label="Aggregated build bonus stats"
            className="space-y-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 lg:sticky lg:top-[68px] lg:self-start"
          >
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#FBBF24]">
                Total Bonus Stats
              </h2>
              <p className="text-[10px] text-[#94A3B8]">
                Sums 6 items + Lv. 60 emblem + unconditional T1 talents. Base hero stats
                are excluded (not published by Moonton CMS).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {statCards.map((card) => (
                <div
                  key={card.label}
                  className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2"
                >
                  <div className="text-[10px] text-[#94A3B8]">{card.label}</div>
                  <div
                    className={`font-mono-nums text-xs sm:text-sm font-bold ${
                      card.accent ?? "text-[#F8FAFC]"
                    }`}
                  >
                    {card.value}
                  </div>
                </div>
              ))}
            </div>

            {stats.activePassives.length > 0 && (
              <div className="space-y-1.5 border-t border-[#2A3650] pt-2.5">
                <h3 className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#CBD5E1]">
                  <Sparkles className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                  <span>Active Passives &amp; Talents</span>
                </h3>
                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                  {stats.activePassives.map((p, idx) => (
                    <div
                      key={`${p.source}-${idx}`}
                      className="rounded-lg border border-[#2A3650]/70 bg-[#0B0F19] p-2 text-[10px]"
                    >
                      <div className="font-bold text-[#F8FAFC]">{p.source}</div>
                      <p className="mt-0.5 leading-snug text-[#94A3B8]">{p.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Hero Picker Dialog */}
      <Dialog.Root open={heroPickerOpen} onOpenChange={setHeroPickerOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75" />
          <Dialog.Content className="fixed inset-x-0 top-0 z-50 flex max-h-[85dvh] flex-col rounded-b-2xl border-b border-[#2A3650] bg-[#131A2A] p-3 text-[#F8FAFC] shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(480px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Dialog.Title className="text-base font-bold">Select Hero</Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close hero picker"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-[#94A3B8]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" aria-hidden="true" />
              <input
                type="search"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="Search hero (typo-tolerant)..."
                aria-label="Search hero for build lab"
                className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] pl-9 pr-3 text-sm text-[#F8FAFC]"
              />
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
              {heroChoices.results.map(({ item: hero }) => (
                <button
                  key={hero.id}
                  type="button"
                  onClick={() => {
                    setState((prev) => ({
                      ...prev,
                      heroId: hero.id,
                      lane: normalizeLaneSlug(hero.primary_lane) ?? prev.lane,
                    }));
                    setHeroPickerOpen(false);
                  }}
                  className="flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] px-2.5 py-1.5 text-left hover:border-[#38BDF8]"
                >
                  <HeroAvatar hero={hero} preferredKind="squarehead" sizeClass="h-8 w-8" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[#F8FAFC]">{hero.name}</div>
                    <div className="truncate text-[11px] text-[#94A3B8]">
                      {hero.lanes.map((l) => getLaneLabel(l, true)).join("/")} · {hero.roles.join("/")}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Equipment Picker Dialog */}
      <Dialog.Root
        open={itemSlotIdx !== null}
        onOpenChange={(open) => {
          if (!open) setItemSlotIdx(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75" />
          <Dialog.Content className="fixed inset-x-0 top-0 z-50 flex max-h-[85dvh] flex-col rounded-b-2xl border-b border-[#2A3650] bg-[#131A2A] p-3 text-[#F8FAFC] shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(520px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Dialog.Title className="text-base font-bold">
                Choose Equipment (Slot {(itemSlotIdx ?? 0) + 1})
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close equipment picker"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-[#94A3B8]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            <div className="space-y-2 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" aria-hidden="true" />
                <input
                  type="search"
                  value={itemQuery}
                  onChange={(e) => setItemQuery(e.target.value)}
                  placeholder="Search item or stat..."
                  aria-label="Search equipment for slot"
                  className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] pl-9 pr-3 text-sm text-[#F8FAFC]"
                />
              </div>
              <div className="no-scrollbar flex flex-nowrap gap-1 overflow-x-auto pb-0.5">
                {EQUIP_CATS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={itemCat === c}
                    onClick={() => setItemCat(c)}
                    className={`min-h-[38px] shrink-0 rounded-lg border px-2.5 text-xs font-semibold ${
                      itemCat === c
                        ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                        : "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8]"
                    }`}
                  >
                    {c === "all" ? "All" : c}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
              {itemChoices.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    if (itemSlotIdx === null) return;
                    setState((prev) => {
                      const next = [...prev.itemIds];
                      next[itemSlotIdx] = it.id;
                      return { ...prev, itemIds: next };
                    });
                    setItemSlotIdx(null);
                  }}
                  className="flex min-h-[52px] w-full items-center gap-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] px-2.5 py-1.5 text-left hover:border-[#38BDF8]"
                >
                  <RefIcon
                    localPath={it.icon}
                    iconUrl={it.icon_url}
                    alt={it.name}
                    appBasePath={appBasePath}
                    className="h-9 w-9"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[#F8FAFC]">{it.name}</span>
                      {it.gold !== null && (
                        <span className="font-mono-nums text-xs text-[#FBBF24]">{it.gold}g</span>
                      )}
                    </div>
                    <div className="truncate font-mono-nums text-[10px] text-[#38BDF8]">
                      {it.stats ? it.stats.split(/\r?\n/).join(" · ") : it.cat}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
