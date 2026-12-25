import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { filterAndRankHeroes } from "../data/heroSearch";
import { getLaneLabel, LANE_ORDER } from "../data/lanes";
import { getTierLookupMap } from "../data/loader";
import type {
  BootBundle,
  DraftState,
  HeroRecord,
  LaneSlug,
  TierLetter,
} from "../data/types";
import { HeroAvatar } from "./HeroAvatar";
import { LaneIcon } from "./LaneIcon";
import { TierBadge } from "./TierBadge";

const ROLE_OPTIONS = [
  "all",
  "Tank",
  "Fighter",
  "Assassin",
  "Mage",
  "Marksman",
  "Support",
] as const;

export interface HeroPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  bundle: BootBundle;
  draft: DraftState;
  rankTier: string;
  daysWindow: number;
  initialLane?: LaneSlug | "all";
  allowHeroId?: number | null;
  restoreFocusEl?: HTMLElement | null;
  onSelectHero: (heroId: number) => void;
}

function getHeroDraftStatus(
  draft: DraftState,
  heroId: number,
  allowHeroId?: number | null,
): string | null {
  if (allowHeroId !== undefined && allowHeroId === heroId) {
    return null;
  }
  const activeBans = draft.bans.slice(0, draft.banLimit);
  if (activeBans.includes(heroId)) {
    return "Banned";
  }
  if (draft.allyIds.includes(heroId)) {
    return "Picked";
  }
  if (draft.enemyIds.includes(heroId)) {
    return "Picked";
  }
  return null;
}

export function HeroPickerDialog({
  open,
  onOpenChange,
  title,
  bundle,
  draft,
  rankTier,
  daysWindow,
  initialLane = "all",
  allowHeroId = null,
  restoreFocusEl = null,
  onSelectHero,
}: HeroPickerDialogProps) {
  const [query, setQuery] = useState("");
  const [laneFilter, setLaneFilter] = useState<LaneSlug | "all">(initialLane);
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [isDesktopSm, setIsDesktopSm] = useState<boolean>(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }
    return window.matchMedia("(min-width: 640px)").matches;
  });
  const [vvBounds, setVvBounds] = useState<{
    top: number;
    height: number;
  } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(min-width: 640px)");
    const onChange = () => setIsDesktopSm(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!open || isDesktopSm || typeof window === "undefined") {
      setVvBounds(null);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) {
      setVvBounds(null);
      return;
    }
    const updateBounds = () => {
      setVvBounds({
        top: Math.max(0, Math.round(vv.offsetTop)),
        height: Math.max(240, Math.floor(vv.height)),
      });
    };
    updateBounds();
    vv.addEventListener("resize", updateBounds);
    vv.addEventListener("scroll", updateBounds);
    window.addEventListener("resize", updateBounds);
    return () => {
      vv.removeEventListener("resize", updateBounds);
      vv.removeEventListener("scroll", updateBounds);
      window.removeEventListener("resize", updateBounds);
    };
  }, [open, isDesktopSm]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setLaneFilter(initialLane);
      setRoleFilter("all");
      if (listRef.current) {
        listRef.current.scrollTop = 0;
      }
    }
  }, [open, initialLane]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }
  }, [query, laneFilter, roleFilter]);

  const sliceKey = `${rankTier}:${daysWindow}`;
  const tierMap = useMemo(
    () => getTierLookupMap(bundle.tierLists, sliceKey),
    [bundle.tierLists, sliceKey],
  );

  const sortedHeroes = useMemo(() => {
    const list: HeroRecord[] = Object.values(bundle.heroes);
    return list.sort((a, b) => {
      const scoreA = tierMap.get(a.id)?.meta_score ?? 0;
      const scoreB = tierMap.get(b.id)?.meta_score ?? 0;
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }
      return a.id - b.id;
    });
  }, [bundle.heroes, tierMap]);

  const searchResult = useMemo(
    () =>
      filterAndRankHeroes(sortedHeroes, (h) => h, query, {
        activeLane: laneFilter,
        roleFilter,
        tieBreak: (a, b) => {
          const scoreA = tierMap.get(a.id)?.meta_score ?? 0;
          const scoreB = tierMap.get(b.id)?.meta_score ?? 0;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return a.id - b.id;
        },
      }),
    [sortedHeroes, query, laneFilter, roleFilter, tierMap],
  );
  const filteredHeroes = searchResult.results;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px]" />
        <Dialog.Content
          onOpenAutoFocus={(event) => {
            const isDesktop =
              typeof window !== "undefined" &&
              typeof window.matchMedia === "function" &&
              window.matchMedia("(min-width: 640px)").matches;
            if (isDesktop && searchRef.current) {
              event.preventDefault();
              searchRef.current.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            if (restoreFocusEl && typeof restoreFocusEl.focus === "function") {
              event.preventDefault();
              restoreFocusEl.focus();
            }
          }}
          style={
            !isDesktopSm && vvBounds
              ? {
                  top: `${vvBounds.top}px`,
                  maxHeight: `${vvBounds.height}px`,
                }
              : undefined
          }
          className="fixed inset-x-0 top-0 z-50 flex max-h-[92dvh] w-full flex-col rounded-b-2xl border-b border-[#2A3650] bg-[#131A2A] p-3 text-[#F8FAFC] shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[82dvh] sm:w-[min(560px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:p-4"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-base font-bold text-[#F8FAFC]">
                {title}
              </Dialog.Title>
              <Dialog.Description className="sr-only">
                Select an available hero. Heroes already picked or banned are
                disabled.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close hero picker"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-[#94A3B8] hover:border-[#38BDF8] hover:text-[#F8FAFC]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="space-y-2 pb-2">
            <div className="grid grid-cols-[minmax(0,1fr)_118px] gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
              <div className="relative min-w-0">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search hero..."
                  aria-label="Search heroes in picker"
                  className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#94A3B8]"
                />
              </div>

              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs sm:text-sm font-medium text-[#F8FAFC]"
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {role === "all" ? "All Roles" : role}
                  </option>
                ))}
              </select>
            </div>

            <div
              role="group"
              aria-label="Filter by lane"
              className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
            >
              <button
                type="button"
                onClick={() => setLaneFilter("all")}
                aria-pressed={laneFilter === "all"}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                  laneFilter === "all"
                    ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                    : "border-[#2A3650] bg-[#1B2438] text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                <LaneIcon lane="all" manifest={bundle.manifest} size={14} />
                <span>Show All</span>
              </button>
              {LANE_ORDER.map((lane) => {
                const active = laneFilter === lane;
                return (
                  <button
                    key={lane}
                    type="button"
                    onClick={() => setLaneFilter(lane)}
                    aria-pressed={active}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                        : "border-[#2A3650] bg-[#1B2438] text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    <LaneIcon lane={lane} manifest={bundle.manifest} size={14} />
                    <span>{getLaneLabel(lane, true)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            ref={listRef}
            className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5"
          >
            {query.trim() && (searchResult.hasCrossLaneMatches || searchResult.hasOnlyFuzzyMatches) && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#BAE6FD]">
                {searchResult.hasCrossLaneMatches && (
                  <span>Showing matches across all lanes</span>
                )}
                {searchResult.hasCrossLaneMatches && searchResult.hasOnlyFuzzyMatches && (
                  <span aria-hidden="true">·</span>
                )}
                {searchResult.hasOnlyFuzzyMatches && (
                  <span>Closest matches for &ldquo;{query.trim()}&rdquo;</span>
                )}
              </div>
            )}
            {filteredHeroes.length === 0 ? (
              <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-6 text-center text-sm text-[#94A3B8]">
                No heroes match your filters.
              </div>
            ) : (
              filteredHeroes.map(({ item: hero, inActiveLane }) => {
                const tierRow = tierMap.get(hero.id);
                const tier = (tierRow?.tier ?? "B") as TierLetter;
                const wr = tierRow
                  ? `${(tierRow.smoothed_win_rate * 100).toFixed(1)}%`
                  : "50.0%";
                const draftStatus = getHeroDraftStatus(
                  draft,
                  hero.id,
                  allowHeroId,
                );
                const disabled = draftStatus !== null;
                const isOffLane =
                  Boolean(query.trim()) && laneFilter !== "all" && !inActiveLane;

                return (
                  <button
                    key={hero.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onSelectHero(hero.id);
                      onOpenChange(false);
                    }}
                    className={`flex min-h-[52px] w-full items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                      disabled
                        ? "cursor-not-allowed border-[#2A3650]/60 bg-[#0B0F19]/60 opacity-45"
                        : "border-[#2A3650] bg-[#0B0F19] hover:border-[#38BDF8] hover:bg-[#1B2438]"
                    }`}
                  >
                    <HeroAvatar
                      hero={hero}
                      preferredKind="squarehead"
                      sizeClass="h-9 w-9"
                    />
                    <TierBadge tier={tier} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-[#F8FAFC]">
                          {hero.name}
                        </span>
                        {isOffLane && (
                          <span className="shrink-0 rounded border border-[#FBBF24]/40 bg-[#78350F]/30 px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF3C7]">
                            Off-lane
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-[#94A3B8]">
                        {hero.lanes
                          .map((l) => getLaneLabel(l, true))
                          .join("/")}{" "}
                        · {hero.roles.join("/")} · WR{" "}
                        <span className="tabular-nums text-[#F8FAFC]">
                          {wr}
                        </span>
                      </div>
                    </div>
                    {draftStatus ? (
                      <span className="shrink-0 rounded-md border border-[#334155] bg-[#1B2438] px-2 py-0.5 text-[11px] font-semibold text-[#CBD5E1]">
                        {draftStatus}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs font-mono-nums text-[#38BDF8]">
                        {(tierRow?.meta_score ?? 50).toFixed(1)}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
