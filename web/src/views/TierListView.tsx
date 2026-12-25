import * as Tabs from "@radix-ui/react-tabs";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AddToDraftPopover } from "../components/AddToDraftPopover";
import { HeroAvatar } from "../components/HeroAvatar";
import { LaneIcon } from "../components/LaneIcon";
import { TierBadge } from "../components/TierBadge";
import { filterAndRankHeroes } from "../data/heroSearch";
import { getLaneLabel, LANE_ORDER } from "../data/lanes";
import { getTierRowsForView } from "../data/loader";
import type {
  AppRoute,
  BootBundle,
  ContextState,
  DraftState,
  HeroRecord,
  LaneSlug,
  TierRow,
} from "../data/types";
import {
  isHeroInDraft,
  type DraftInsertResult,
  type DraftInsertTarget,
} from "../state/persistence";
import { heroSlug } from "../state/router";

type CompareMode = "off" | "epic" | "legend" | "mythic" | "30d";
type SortColumnId =
  | "meta_score"
  | "smoothed_win_rate"
  | "match_presence"
  | "ban_rate"
  | "contest_rate";

interface TierListRowView extends TierRow {
  hero: HeroRecord;
  deltaScore: number | null;
  deltaWr: number | null;
  deltaRank: number | null;
}

interface TierListViewProps {
  bundle: BootBundle;
  context: ContextState;
  draft: DraftState;
  initialLane?: LaneSlug | null;
  appBasePath?: string;
  onAddToDraft: (
    heroId: number,
    target: DraftInsertTarget,
    preferredLane?: string,
  ) => DraftInsertResult;
  onNavigate: (route: AppRoute) => void;
  onOpenHero?: (slug: string) => void;
}

interface TierTableMeta {
  draft: DraftState;
  appBasePath: string;
  onAddToDraft: (
    heroId: number,
    target: DraftInsertTarget,
    preferredLane?: string,
  ) => DraftInsertResult;
  onNavigate: (route: AppRoute) => void;
  onOpenHero?: (slug: string) => void;
}

function formatSigned(val: number, decimals = 1, suffix = ""): string {
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(decimals)}${suffix}`;
}

function DeltaPill({
  deltaScore,
  deltaRank,
}: {
  deltaScore: number | null;
  deltaRank: number | null;
}) {
  if (deltaScore === null) {
    return null;
  }
  const positive = deltaScore > 0.05;
  const negative = deltaScore < -0.05;
  const colorClass = positive
    ? "bg-[#064E3B]/50 text-[#34D399]"
    : negative
      ? "bg-[#881337]/50 text-[#FDA4AF]"
      : "bg-[#1E293B] text-[#94A3B8]";
  const rankLabel =
    deltaRank !== null && deltaRank !== 0
      ? ` (${deltaRank > 0 ? `+${deltaRank}` : deltaRank}rk)`
      : "";

  return (
    <span
      className={`inline-flex items-center rounded px-1 py-0.5 font-mono-nums text-[11px] font-semibold leading-none ${colorClass}`}
      title={`Score delta ${formatSigned(deltaScore, 2)}${rankLabel}`}
    >
      Δ{formatSigned(deltaScore, 1)}
    </span>
  );
}

const columnHelper = createColumnHelper<TierListRowView>();

export function TierListView({
  bundle,
  context,
  draft,
  initialLane = null,
  appBasePath = "./",
  onAddToDraft,
  onNavigate,
  onOpenHero,
}: TierListViewProps) {
  const [search, setSearch] = useState("");
  const [lane, setLane] = useState<LaneSlug | "all">(initialLane ?? "all");

  useEffect(() => {
    if (initialLane !== null && initialLane !== undefined) {
      setLane(initialLane);
    }
  }, [initialLane]);
  const [role, setRole] = useState<string>("all");
  const [normalizeByRole, setNormalizeByRole] = useState(false);
  const [compareMode, setCompareMode] = useState<CompareMode>("off");
  const [sortKey, setSortKey] = useState<SortColumnId>("meta_score");
  const [sorting, setSorting] = useState<SortingState>([
    { id: "meta_score", desc: true },
  ]);

  const sliceKey = `${context.rank}:${context.days}`;

  const compareSliceKey = useMemo(() => {
    if (compareMode === "off") return null;
    if (compareMode === "30d") return `${context.rank}:30`;
    return `${compareMode}:${context.days}`;
  }, [compareMode, context.rank, context.days]);

  const roleOptions = useMemo(() => {
    const vals = Object.values(bundle.manifest.roles);
    return vals.length > 0
      ? vals
      : ["Tank", "Fighter", "Assassin", "Mage", "Marksman", "Support"];
  }, [bundle.manifest.roles]);

  const activeRows = useMemo(
    () =>
      getTierRowsForView({
        tierLists: bundle.tierLists,
        heroes: bundle.heroes,
        sliceKey,
        lane,
        role,
        normalizeByRole,
      }),
    [bundle.tierLists, bundle.heroes, sliceKey, lane, role, normalizeByRole],
  );

  const compareByHeroId = useMemo(() => {
    if (!compareSliceKey) {
      return null;
    }
    const compareRows = getTierRowsForView({
      tierLists: bundle.tierLists,
      heroes: bundle.heroes,
      sliceKey: compareSliceKey,
      lane,
      role,
      normalizeByRole,
    });
    const map = new Map<number, TierRow>();
    for (const r of compareRows) {
      map.set(r.hero_id, r);
    }
    return map;
  }, [
    compareSliceKey,
    bundle.tierLists,
    bundle.heroes,
    lane,
    role,
    normalizeByRole,
  ]);

  const globalRowsForSearch = useMemo(
    () =>
      getTierRowsForView({
        tierLists: bundle.tierLists,
        heroes: bundle.heroes,
        sliceKey,
        lane: "all",
        role,
        normalizeByRole: false,
      }),
    [bundle.tierLists, bundle.heroes, sliceKey, role],
  );

  const searchMeta = useMemo(() => {
    const query = search.trim();
    const sourceRows = query && lane !== "all" ? globalRowsForSearch : activeRows;
    return filterAndRankHeroes(
      sourceRows,
      (r) => bundle.heroes[String(r.hero_id)],
      query,
      {
        activeLane: lane,
        roleFilter: role,
        tieBreak: (a, b) => {
          const ra = activeRows.find((x) => x.hero_id === a.id)?.meta_score ?? 0;
          const rb = activeRows.find((x) => x.hero_id === b.id)?.meta_score ?? 0;
          if (rb !== ra) return rb - ra;
          return a.id - b.id;
        },
      },
    );
  }, [activeRows, globalRowsForSearch, bundle.heroes, search, lane, role]);

  const mergedRows = useMemo<TierListRowView[]>(() => {
    const list: TierListRowView[] = [];
    for (const { item: r } of searchMeta.results) {
      const hero = bundle.heroes[String(r.hero_id)];
      if (!hero) continue;

      const base = compareByHeroId?.get(r.hero_id);
      list.push({
        ...r,
        hero,
        deltaScore: base ? r.meta_score - base.meta_score : null,
        deltaWr: base ? r.smoothed_win_rate - base.smoothed_win_rate : null,
        deltaRank: base ? base.meta_rank - r.meta_rank : null,
      });
    }
    return list;
  }, [searchMeta, bundle.heroes, compareByHeroId]);

  const mobileSortedRows = useMemo(() => {
    const activeSort = sorting[0] ?? { id: sortKey, desc: true };
    const copy = [...mergedRows];
    copy.sort((a, b) => {
      const dir = activeSort.desc ? -1 : 1;
      const col = activeSort.id;
      if (col === "hero") {
        return a.hero.name.localeCompare(b.hero.name) * -dir;
      }
      if (col === "meta_rank") {
        return (a.meta_rank - b.meta_rank) * -dir;
      }
      const av = (a[col as keyof TierListRowView] as number) ?? 0;
      const bv = (b[col as keyof TierListRowView] as number) ?? 0;
      if (av !== bv) {
        return (av - bv) * dir;
      }
      return a.meta_rank - b.meta_rank;
    });
    return copy;
  }, [mergedRows, sorting, sortKey]);

  const handleSortSelect = (nextSort: SortColumnId) => {
    setSortKey(nextSort);
    setSorting([{ id: nextSort, desc: true }]);
  };

  const resetFilters = () => {
    setSearch("");
    setLane("all");
    setRole("all");
    setNormalizeByRole(false);
    setCompareMode("off");
    setSortKey("meta_score");
    setSorting([{ id: "meta_score", desc: true }]);
  };

  const columns = useMemo(
    () => [
      columnHelper.accessor("meta_rank", {
        id: "meta_rank",
        header: "#",
        cell: (info) => (
          <span className="font-mono-nums text-xs font-semibold text-[#94A3B8]">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.hero.name, {
        id: "hero",
        header: "Hero",
        cell: (info) => {
          const row = info.row.original;
          const meta = info.table.options.meta as TierTableMeta | undefined;
          const slug = heroSlug(row.hero.name);
          const href = `${meta?.appBasePath ?? "./"}heroes/${slug}/`;
          return (
            <a
              href={href}
              onClick={(e) => {
                if (!meta?.onOpenHero) return;
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                meta.onOpenHero(slug);
              }}
              className="group flex min-h-[44px] min-w-0 items-center gap-2.5 rounded-lg pr-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
            >
              <HeroAvatar
                hero={row.hero}
                preferredKind="squarehead"
                sizeClass="h-9 w-9"
              />
              <div className="min-w-0">
                <div className="truncate font-semibold text-[#F8FAFC] group-hover:text-[#38BDF8]">
                  {row.hero.name}
                </div>
                <div className="truncate text-xs text-[#94A3B8]">
                  {row.hero.roles.join(" / ")} ·{" "}
                  {getLaneLabel(row.hero.primary_lane, true)}
                </div>
              </div>
            </a>
          );
        },
      }),
      columnHelper.accessor("tier", {
        id: "tier",
        header: "Tier",
        enableSorting: false,
        cell: (info) => <TierBadge tier={info.getValue()} />,
      }),
      columnHelper.accessor("meta_score", {
        id: "meta_score",
        header: "Score",
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex items-center justify-end gap-1.5">
              <span className="font-mono-nums font-bold text-[#F8FAFC]">
                {info.getValue().toFixed(2)}
              </span>
              <DeltaPill
                deltaScore={row.deltaScore}
                deltaRank={row.deltaRank}
              />
            </div>
          );
        },
      }),
      columnHelper.accessor("smoothed_win_rate", {
        id: "smoothed_win_rate",
        header: "Win%",
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="text-right font-mono-nums">
              <div className="text-[#F8FAFC]">
                {(info.getValue() * 100).toFixed(1)}%
              </div>
              {row.deltaWr !== null && (
                <div
                  className={`text-[11px] ${
                    row.deltaWr > 0.0005
                      ? "text-[#34D399]"
                      : row.deltaWr < -0.0005
                        ? "text-[#FDA4AF]"
                        : "text-[#94A3B8]"
                  }`}
                >
                  {formatSigned(row.deltaWr * 100, 1, "%")}
                </div>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor("match_presence", {
        id: "match_presence",
        header: "Pres%",
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex justify-end">
              <Tooltip.Root>
                <Tooltip.Trigger asChild>
                  <button
                    type="button"
                    className="min-h-[44px] px-1 font-mono-nums text-[#F8FAFC] underline decoration-dotted decoration-[#64748B] underline-offset-4"
                  >
                    {(info.getValue() * 100).toFixed(1)}%
                  </button>
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content
                    sideOffset={4}
                    className="z-50 rounded-lg border border-[#2A3650] bg-[#1B2438] px-2.5 py-1.5 text-xs text-[#F8FAFC] shadow-xl"
                  >
                    Raw Pick Share: {(row.pick_rate * 100).toFixed(2)}% (10
                    picks/match)
                    <Tooltip.Arrow className="fill-[#2A3650]" />
                  </Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>
            </div>
          );
        },
      }),
      columnHelper.accessor("ban_rate", {
        id: "ban_rate",
        header: "Ban%",
        cell: (info) => (
          <span className="font-mono-nums text-[#F8FAFC]">
            {(info.getValue() * 100).toFixed(1)}%
          </span>
        ),
      }),
      columnHelper.accessor("contest_rate", {
        id: "contest_rate",
        header: "Contest%",
        cell: (info) => (
          <span className="font-mono-nums font-semibold text-[#FBBF24]">
            {(info.getValue() * 100).toFixed(1)}%
          </span>
        ),
      }),
      columnHelper.display({
        id: "actions",
        header: "+ Draft",
        cell: (info) => {
          const row = info.row.original;
          const meta = info.table.options.meta as TierTableMeta | undefined;
          if (!meta) return null;
          return (
            <div className="flex justify-end">
              <AddToDraftPopover
                hero={row.hero}
                inDraft={isHeroInDraft(meta.draft, row.hero.id)}
                onAdd={meta.onAddToDraft}
                onNavigate={meta.onNavigate}
              />
            </div>
          );
        },
      }),
    ],
    [],
  );

  const tableMeta = useMemo<TierTableMeta>(
    () => ({ draft, appBasePath, onAddToDraft, onNavigate, onOpenHero }),
    [draft, appBasePath, onAddToDraft, onNavigate, onOpenHero],
  );

  const table = useReactTable({
    data: mergedRows,
    columns,
    meta: tableMeta,
    state: { sorting },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      setSorting(next);
      if (next[0] && next[0].id in SORT_ID_SET) {
        setSortKey(next[0].id as SortColumnId);
      }
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const activeLaneLabel =
    lane === "all" ? "All Lanes" : getLaneLabel(lane, false);
  const activeRoleLabel = role === "all" ? "All Roles" : role;
  const contextSubtitle = `${
    bundle.manifest.rank_labels[context.rank] ?? context.rank
  } · ${bundle.manifest.timeframes[String(context.days)] ?? `${context.days}d`}`;

  const activeRankTitle =
    bundle.manifest.rank_labels[context.rank] ?? context.rank;
  const headingText =
    lane === "all"
      ? `MLBB ${activeRankTitle} Meta Tier List`
      : `MLBB ${getLaneLabel(lane, false)} Tier List — ${activeRankTitle}`;

  return (
    <Tooltip.Provider delayDuration={180}>
      <section aria-label="Meta Tier List" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2 px-0.5">
          <h1 className="truncate text-base sm:text-lg font-bold tracking-tight text-[#F8FAFC]">
            {headingText}
          </h1>
          <span className="hidden sm:inline shrink-0 text-xs text-[#94A3B8]">
            {contextSubtitle}
          </span>
        </div>
        {/* Non-sticky filters so 4-5 cards fit above the fold on 360x800 */}
        <div className="space-y-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5 sm:p-3">
          {/* Row 1: Search + Delta */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search hero..."
                aria-label="Search heroes"
                className="h-[44px] min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder:text-[#94A3B8]"
              />
            </div>

            <select
              aria-label="Compare rank delta"
              value={compareMode}
              onChange={(e) => setCompareMode(e.target.value as CompareMode)}
              className="h-[44px] min-h-[44px] shrink-0 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs sm:text-sm font-medium text-[#F8FAFC]"
            >
              <option value="off">Δ vs: Off</option>
              <option value="epic">Δ vs Epic</option>
              <option value="legend">Δ vs Legend</option>
              <option value="mythic">Δ vs Mythic</option>
              <option value="30d">Δ vs 30d</option>
            </select>
          </div>

          {/* Row 2: Role + Sort (+ optional Role Scoring toggle) */}
          {search.trim() && (searchMeta.hasCrossLaneMatches || searchMeta.hasOnlyFuzzyMatches) && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#BAE6FD]">
              {searchMeta.hasCrossLaneMatches && (
                <span>Showing matches across all lanes</span>
              )}
              {searchMeta.hasCrossLaneMatches && searchMeta.hasOnlyFuzzyMatches && (
                <span aria-hidden="true">·</span>
              )}
              {searchMeta.hasOnlyFuzzyMatches && (
                <span>Closest matches for &ldquo;{search.trim()}&rdquo;</span>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <select
              aria-label="Filter by role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="h-[44px] min-h-[44px] w-full sm:w-auto rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs sm:text-sm text-[#F8FAFC]"
            >
              <option value="all">Role: All</option>
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort tier list"
              value={sortKey}
              onChange={(e) => handleSortSelect(e.target.value as SortColumnId)}
              className="h-[44px] min-h-[44px] w-full sm:w-auto rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs sm:text-sm text-[#F8FAFC]"
            >
              <option value="meta_score">Sort: Score</option>
              <option value="smoothed_win_rate">Sort: Win%</option>
              <option value="match_presence">Sort: Pres%</option>
              <option value="ban_rate">Sort: Ban%</option>
              <option value="contest_rate">Sort: Contest%</option>
            </select>

            {role !== "all" && lane === "all" && (
              <button
                type="button"
                aria-pressed={normalizeByRole}
                onClick={() => setNormalizeByRole((v) => !v)}
                className={`col-span-2 sm:col-span-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  normalizeByRole
                    ? "border-[#FBBF24] bg-[#78350F]/40 text-[#FEF3C7]"
                    : "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Score by Role</span>
              </button>
            )}
          </div>

          {/* Row 3: Horizontal-scroll Lane Chips (Radix Tabs) */}
          <Tabs.Root
            value={lane}
            onValueChange={(val) => setLane(val as LaneSlug | "all")}
          >
            <Tabs.List
              aria-label="Lane filter"
              className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            >
              <Tabs.Trigger
                value="all"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 text-xs sm:text-sm font-medium text-[#94A3B8] data-[state=active]:border-[#38BDF8] data-[state=active]:bg-[#38BDF8]/15 data-[state=active]:text-[#F8FAFC]"
              >
                <LaneIcon lane="all" manifest={bundle.manifest} size={15} />
                <span>All</span>
              </Tabs.Trigger>
              {LANE_ORDER.map((laneSlug) => (
                <Tabs.Trigger
                  key={laneSlug}
                  value={laneSlug}
                  aria-label={getLaneLabel(laneSlug, false)}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 text-xs sm:text-sm font-medium text-[#94A3B8] data-[state=active]:border-[#38BDF8] data-[state=active]:bg-[#38BDF8]/15 data-[state=active]:text-[#F8FAFC]"
                >
                  <LaneIcon
                    lane={laneSlug}
                    manifest={bundle.manifest}
                    size={16}
                  />
                  <span>{getLaneLabel(laneSlug, true)}</span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </Tabs.Root>

          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]"
          >
            <span>
              <strong className="text-[#F8FAFC]">{mergedRows.length}</strong>{" "}
              heroes · {contextSubtitle}
              {lane !== "all" ? ` · ${activeLaneLabel} (normalized)` : ""}
              {role !== "all"
                ? ` · ${activeRoleLabel}${normalizeByRole && lane === "all" ? " (normalized)" : ""}`
                : ""}
            </span>
            {compareMode !== "off" && (
              <span className="text-[#38BDF8]">
                Comparing vs{" "}
                {compareMode === "30d"
                  ? "Past 30 days"
                  : bundle.manifest.rank_labels[compareMode] ?? compareMode}
              </span>
            )}
          </div>
        </div>

        {/* Empty State */}
        {mobileSortedRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-8 text-center">
            <p className="text-sm text-[#94A3B8]">
              No heroes match{" "}
              <strong className="text-[#F8FAFC]">
                {search.trim() ? `'${search.trim()}'` : "current filters"}
              </strong>{" "}
              in{" "}
              <strong className="text-[#F8FAFC]">
                {activeLaneLabel} / {activeRoleLabel}
              </strong>
              .
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[44px] rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-4 text-sm font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            {/* Mobile 2-Row Cards (< 768px) */}
            <div className="space-y-2 md:hidden">
              {mobileSortedRows.map((row) => (
                <article
                  key={row.hero_id}
                  className="rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <a
                      href={`${appBasePath}heroes/${heroSlug(row.hero.name)}/`}
                      onClick={(e) => {
                        if (!onOpenHero) return;
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                          return;
                        }
                        e.preventDefault();
                        onOpenHero(heroSlug(row.hero.name));
                      }}
                      className="group flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
                    >
                      <HeroAvatar
                        hero={row.hero}
                        preferredKind="squarehead"
                        sizeClass="h-10 w-10"
                      />
                      <TierBadge tier={row.tier} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="shrink-0 font-mono-nums text-xs text-[#94A3B8]">
                            #{row.meta_rank}
                          </span>
                          <h2 className="truncate text-sm font-semibold text-[#F8FAFC] group-hover:text-[#38BDF8]">
                            {row.hero.name}
                          </h2>
                        </div>
                        <p className="truncate text-xs text-[#94A3B8]">
                          {row.hero.roles.join(" / ")} ·{" "}
                          {getLaneLabel(row.hero.primary_lane, true)}
                        </p>
                      </div>
                    </a>

                    <div className="shrink-0 text-right">
                      <div className="font-mono-nums text-sm font-bold text-[#F8FAFC]">
                        {row.meta_score.toFixed(1)}
                      </div>
                      {row.deltaScore !== null && (
                        <DeltaPill
                          deltaScore={row.deltaScore}
                          deltaRank={row.deltaRank}
                        />
                      )}
                    </div>

                    <AddToDraftPopover
                      hero={row.hero}
                      inDraft={isHeroInDraft(draft, row.hero.id)}
                      onAdd={onAddToDraft}
                      onNavigate={onNavigate}
                    />
                  </div>

                  <div className="mt-2 grid grid-cols-4 gap-1.5 border-t border-[#2A3650]/70 pt-1.5 text-center font-mono-nums text-xs">
                    <div className="flex min-h-[44px] flex-col items-center justify-center">
                      <span className="text-[11px] text-[#94A3B8]">WR</span>
                      <span className="font-semibold text-[#F8FAFC]">
                        {(row.smoothed_win_rate * 100).toFixed(1)}%
                      </span>
                    </div>

                    <Tooltip.Root>
                      <Tooltip.Trigger asChild>
                        <button
                          type="button"
                          aria-label={`Match presence ${(row.match_presence * 100).toFixed(1)}%, raw pick share ${(row.pick_rate * 100).toFixed(2)}%`}
                          className="flex min-h-[44px] w-full flex-col items-center justify-center rounded hover:bg-[#1B2438]"
                        >
                          <span className="text-[11px] text-[#94A3B8] underline decoration-dotted decoration-[#64748B]">
                            Pres
                          </span>
                          <span className="font-semibold text-[#F8FAFC]">
                            {(row.match_presence * 100).toFixed(1)}%
                          </span>
                        </button>
                      </Tooltip.Trigger>
                      <Tooltip.Portal>
                        <Tooltip.Content
                          sideOffset={4}
                          className="z-50 rounded-lg border border-[#2A3650] bg-[#1B2438] px-2.5 py-1.5 text-xs text-[#F8FAFC] shadow-xl"
                        >
                          Raw Pick Share: {(row.pick_rate * 100).toFixed(2)}%
                          (10 picks/match)
                          <Tooltip.Arrow className="fill-[#2A3650]" />
                        </Tooltip.Content>
                      </Tooltip.Portal>
                    </Tooltip.Root>

                    <div className="flex min-h-[44px] flex-col items-center justify-center">
                      <span className="text-[11px] text-[#94A3B8]">Ban</span>
                      <span className="font-semibold text-[#F8FAFC]">
                        {(row.ban_rate * 100).toFixed(1)}%
                      </span>
                    </div>

                    <div className="flex min-h-[44px] flex-col items-center justify-center">
                      <span className="text-[11px] text-[#94A3B8]">Cst</span>
                      <span className="font-semibold text-[#FBBF24]">
                        {(row.contest_rate * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop TanStack Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-[#2A3650] bg-[#131A2A]">
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <thead className="border-b border-[#2A3650] bg-[#1B2438] text-xs uppercase tracking-wide text-[#94A3B8]">
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => {
                        const canSort = header.column.getCanSort();
                        const sorted = header.column.getIsSorted();
                        const isNumeric =
                          header.column.id !== "hero" &&
                          header.column.id !== "meta_rank" &&
                          header.column.id !== "tier";
                        const widthClass = DESKTOP_COL_WIDTHS[header.column.id] ?? "";

                        return (
                          <th
                            key={header.id}
                            className={`px-3 py-1 font-semibold ${widthClass} ${
                              isNumeric ? "text-right" : "text-left"
                            }`}
                          >
                            {canSort ? (
                              <button
                                type="button"
                                onClick={header.column.getToggleSortingHandler()}
                                className={`inline-flex min-h-[44px] items-center gap-1 hover:text-[#F8FAFC] ${
                                  isNumeric ? "ml-auto justify-end" : ""
                                }`}
                              >
                                {flexRender(
                                  header.column.columnDef.header,
                                  header.getContext(),
                                )}
                                {sorted === "asc" ? (
                                  <ArrowUp className="h-3.5 w-3.5 text-[#38BDF8]" />
                                ) : sorted === "desc" ? (
                                  <ArrowDown className="h-3.5 w-3.5 text-[#38BDF8]" />
                                ) : (
                                  <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
                                )}
                              </button>
                            ) : (
                              <div
                                className={`inline-flex min-h-[44px] items-center ${
                                  isNumeric ? "justify-end w-full" : ""
                                }`}
                              >
                                {flexRender(
                                  header.column.columnDef.header,
                                  header.getContext(),
                                )}
                              </div>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-[#2A3650]/70">
                  {table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-[#1B2438]/60"
                    >
                      {row.getVisibleCells().map((cell) => {
                        const isNumeric =
                          cell.column.id !== "hero" &&
                          cell.column.id !== "meta_rank" &&
                          cell.column.id !== "tier";
                        return (
                          <td
                            key={cell.id}
                            className={`px-3 py-2 align-middle ${
                              isNumeric ? "text-right" : "text-left"
                            }`}
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </Tooltip.Provider>
  );
}

const SORT_ID_SET: Record<SortColumnId, true> = {
  meta_score: true,
  smoothed_win_rate: true,
  match_presence: true,
  ban_rate: true,
  contest_rate: true,
};

const DESKTOP_COL_WIDTHS: Record<string, string> = {
  meta_rank: "w-[56px]",
  hero: "w-[28%]",
  tier: "w-[68px]",
  meta_score: "w-[130px]",
  smoothed_win_rate: "w-[92px]",
  match_presence: "w-[88px]",
  ban_rate: "w-[80px]",
  contest_rate: "w-[92px]",
  actions: "w-[104px]",
};
