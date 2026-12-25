import * as Popover from "@radix-ui/react-popover";
import * as Tabs from "@radix-ui/react-tabs";
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  Info,
  Plus,
  RotateCcw,
  ShieldAlert,
  Swords,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { HeroAvatar } from "../components/HeroAvatar";
import { DraftSlotBuildPreview } from "../components/DraftSlotBuildPreview";
import { RefIcon } from "../components/HeroBuildsSection";
import { HeroPickerDialog } from "../components/HeroPickerDialog";
import { LaneIcon } from "../components/LaneIcon";
import { ProvenanceBadge } from "../components/ProvenanceBadge";
import { TierBadge } from "../components/TierBadge";
import { getLaneLabel, LANE_ORDER, normalizeLaneSlug } from "../data/lanes";
import { loadHeroBuilds, loadReferenceCatalog } from "../data/loader";
import type {
  BanLimit,
  BootBundle,
  ContextState,
  DraftState,
  HeroBuildsBundle,
  HeroRecord,
  LaneSlug,
  ReferenceCatalogBundle,
} from "../data/types";
import { recommendCounterItems, suggestBuildSwapsForAlly } from "../engine/counterItems";
import {
  extractCompactTeams,
  predictDraft,
  recommendBans,
  recommendPicks,
} from "../engine/draftEngine";
import {
  addHeroToDraft,
  setDraftBanSlot,
  setDraftPickSlot,
  setDraftSlotLane,
  swapDraftSides,
} from "../state/persistence";

interface DraftViewProps {
  bundle: BootBundle;
  context: ContextState;
  draft: DraftState;
  dataBasePath?: string;
  appBasePath?: string;
  onDraftChange: (next: DraftState) => void;
  onBanLimitManualChange: (limit: BanLimit) => void;
  onResetDraft: () => void;
  onOpenHeroBuilds?: (hero: HeroRecord, lane: LaneSlug) => void;
  onOpenBuildLab?: (query: string) => void;
  onOpenArmoryItems?: () => void;
}

type PickerTarget =
  | {
      kind: "pick";
      side: "ally" | "enemy";
      slotIdx: number;
      lane: LaneSlug;
      allowHeroId: number | null;
    }
  | {
      kind: "ban";
      banIdx: number;
      allowHeroId: number | null;
    };

function formatSigned(val: number, decimals = 2): string {
  const fixed = val.toFixed(decimals);
  if (val > 0) {
    return `+${fixed}`;
  }
  return fixed;
}

function edgeBadgeClass(val: number): string {
  if (val > 0.005) {
    return "border-[#34D399]/35 bg-[#064E3B]/40 text-[#34D399]";
  }
  if (val < -0.005) {
    return "border-[#FB7185]/35 bg-[#881337]/40 text-[#FDA4AF]";
  }
  return "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8]";
}

interface EdgePillProps {
  label: string;
  value: number;
  description: string;
}

function EdgePill({ label, value, description }: EdgePillProps) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={`flex min-h-[44px] w-full items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-[#38BDF8] ${edgeBadgeClass(value)}`}
        >
          <span className="inline-flex items-center gap-1 truncate">
            <span>{label}</span>
            <Info className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
          </span>
          <span className="font-mono-nums shrink-0">
            {formatSigned(value, 2)}
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-64 rounded-xl border border-[#2A3650] bg-[#1B2438] p-3 text-xs text-[#F8FAFC] shadow-2xl"
        >
          <div className="mb-1 flex items-center justify-between font-semibold">
            <span>{label} Edge (Log-Odds)</span>
            <span className="font-mono-nums text-[#38BDF8]">
              {formatSigned(value, 4)}
            </span>
          </div>
          <p className="leading-relaxed text-[#94A3B8]">{description}</p>
          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

interface BanSlotButtonProps {
  banIdx: number;
  sideLabel: "Blue" | "Red";
  sideDisplayIdx: number;
  hero: HeroRecord | undefined;
  onOpenPicker: (el: HTMLElement | null) => void;
  onClearBan: () => void;
}

function BanSlotButton({
  sideLabel,
  sideDisplayIdx,
  hero,
  onOpenPicker,
  onClearBan,
}: BanSlotButtonProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  if (!hero) {
    return (
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => onOpenPicker(e.currentTarget)}
        aria-label={`Add ${sideLabel} Ban ${sideDisplayIdx}`}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-dashed border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] transition-colors hover:border-[#FBBF24] hover:text-[#FBBF24]"
      >
        <Ban className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  }

  return (
    <Popover.Root open={popoverOpen} onOpenChange={setPopoverOpen}>
      <Popover.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`${sideLabel} Ban ${sideDisplayIdx}: ${hero.name}`}
          className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#FBBF24]/50 bg-[#0B0F19] p-1 transition-colors hover:border-[#FBBF24]"
        >
          <HeroAvatar
            hero={hero}
            preferredKind="squarehead"
            sizeClass="h-8 w-8"
          />
          <span
            className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#FB7185] text-[10px] font-bold text-[#0B0F19]"
            aria-hidden="true"
          >
            ×
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-48 rounded-xl border border-[#2A3650] bg-[#1B2438] p-2 text-xs text-[#F8FAFC] shadow-2xl"
        >
          <div className="mb-1.5 truncate border-b border-[#2A3650] pb-1 font-semibold">
            Banned: {hero.name}
          </div>
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                onOpenPicker(triggerRef.current);
              }}
              className="flex min-h-[44px] w-full items-center rounded-lg border border-[#2A3650] bg-[#131A2A] px-3 text-left font-semibold text-[#38BDF8] hover:border-[#38BDF8]"
            >
              Replace Ban
            </button>
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                onClearBan();
              }}
              className="flex min-h-[44px] w-full items-center rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-3 text-left font-semibold text-[#FDA4AF] hover:bg-[#FB7185]/20"
            >
              Clear Ban
            </button>
          </div>
          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function useIsDesktopSm(): boolean {
  const [isSm, setIsSm] = useState(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }
    return window.matchMedia("(min-width: 640px)").matches;
  });

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(min-width: 640px)");
    const onChange = () => setIsSm(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isSm;
}

interface DraftTeamSlotProps {
  side: "ally" | "enemy";
  slotLane: LaneSlug;
  assignedLane: LaneSlug | null;
  hero: HeroRecord | undefined;
  isDesktopSm: boolean;
  rankTier: string;
  dataBasePath: string;
  appBasePath: string;
  onOpenPicker: (el: HTMLElement | null) => void;
  onClearSlot: () => void;
  onChangeLane: (lane: LaneSlug | null) => void;
  onViewFullBuilds: (hero: HeroRecord, lane: LaneSlug) => void;
  onCustomizeBuild: (query: string) => void;
}

function DraftTeamSlot({
  side,
  slotLane,
  assignedLane,
  hero,
  isDesktopSm,
  rankTier,
  dataBasePath,
  appBasePath,
  onOpenPicker,
  onClearSlot,
  onChangeLane,
  onViewFullBuilds,
  onCustomizeBuild,
}: DraftTeamSlotProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const mobileBtnRef = useRef<HTMLButtonElement>(null);
  const desktopChangeRef = useRef<HTMLButtonElement>(null);

  const isBlue = side === "ally";
  const sideLabel = isBlue ? "Blue" : "Red";
  const laneShort = getLaneLabel(slotLane, true);
  const effectiveLane =
    assignedLane ?? normalizeLaneSlug(hero?.primary_lane) ?? slotLane;
  const isFlexOverridden = hero !== undefined && effectiveLane !== slotLane;

  if (!hero) {
    return (
      <button
        type="button"
        onClick={(e) => onOpenPicker(e.currentTarget)}
        aria-label={`Pick ${sideLabel} ${laneShort}`}
        className={`flex min-h-[48px] w-full items-center justify-center gap-1 rounded-lg border border-dashed px-2 text-xs font-medium transition-colors ${
          isBlue
            ? "border-[#38BDF8]/40 bg-[#0B0F19] text-[#94A3B8] hover:border-[#38BDF8] hover:text-[#38BDF8]"
            : "border-[#FB7185]/40 bg-[#0B0F19] text-[#94A3B8] hover:border-[#FB7185] hover:text-[#FDA4AF]"
        }`}
      >
        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">Pick {laneShort}</span>
      </button>
    );
  }

  const slotBorder = isBlue
    ? "border-[#38BDF8]/50 bg-[#0B0F19]"
    : "border-[#FB7185]/50 bg-[#0B0F19]";

  if (!isDesktopSm) {
    return (
      <Popover.Root open={popoverOpen} onOpenChange={setPopoverOpen}>
        <Popover.Trigger asChild>
          <button
            ref={mobileBtnRef}
            type="button"
            aria-label={`${sideLabel} ${laneShort}: ${hero.name}`}
            className={`flex min-h-[48px] w-full items-center gap-1.5 rounded-lg border px-1.5 py-1 text-left transition-colors ${slotBorder}`}
          >
            <HeroAvatar
              hero={hero}
              preferredKind="squarehead"
              sizeClass="h-7 w-7"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[#F8FAFC]">
                {hero.name}
              </div>
              {isFlexOverridden && (
                <div className="text-[10px] font-medium text-[#FBBF24]">
                  Flex: {getLaneLabel(effectiveLane, true)}
                </div>
              )}
            </div>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            sideOffset={6}
            collisionPadding={12}
            className="z-50 max-h-[75dvh] w-[min(272px,calc(100vw-24px))] overflow-y-auto rounded-xl border border-[#2A3650] bg-[#1B2438] p-2.5 text-xs text-[#F8FAFC] shadow-2xl"
          >
            <div className="mb-2 border-b border-[#2A3650] pb-1.5">
              <div className="truncate text-sm font-semibold">{hero.name}</div>
              <div className="text-[#94A3B8]">
                {sideLabel} · Assigned:{" "}
                <span className="text-[#F8FAFC]">
                  {getLaneLabel(effectiveLane, true)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setPopoverOpen(false);
                  onOpenPicker(mobileBtnRef.current);
                }}
                className="flex min-h-[44px] w-full items-center rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 text-left font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
              >
                Replace Hero
              </button>

              <button
                type="button"
                onClick={() => {
                  setPopoverOpen(false);
                  onClearSlot();
                }}
                className="flex min-h-[44px] w-full items-center rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-3 text-left font-semibold text-[#FDA4AF] hover:bg-[#FB7185]/20"
              >
                Clear Slot
              </button>

              <div className="pt-1">
                <div className="mb-1 text-[11px] font-medium text-[#94A3B8]">
                  Flex Lane Override
                </div>
                <div className="flex flex-wrap gap-1">
                  {LANE_ORDER.map((lane) => {
                    const active = assignedLane === lane;
                    return (
                      <button
                        key={lane}
                        type="button"
                        onClick={() => {
                          onChangeLane(lane);
                          setPopoverOpen(false);
                        }}
                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border px-2 text-[11px] font-semibold ${
                          active
                            ? "border-[#FBBF24] bg-[#FBBF24]/15 text-[#FBBF24]"
                            : "border-[#2A3650] bg-[#131A2A] text-[#94A3B8]"
                        }`}
                      >
                        {getLaneLabel(lane, true)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {popoverOpen && (
              <DraftSlotBuildPreview
                hero={hero}
                effectiveLane={effectiveLane}
                rankTier={rankTier}
                dataBasePath={dataBasePath}
                appBasePath={appBasePath}
                onViewFullBuilds={(h, lane) => {
                  setPopoverOpen(false);
                  onViewFullBuilds(h, lane);
                }}
                onCustomizeBuild={(q) => {
                  setPopoverOpen(false);
                  onCustomizeBuild(q);
                }}
              />
            )}
            <Popover.Arrow className="fill-[#2A3650]" />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  return (
    <div
      className={`flex min-h-[48px] w-full items-center gap-2 rounded-lg border px-2 py-1 ${slotBorder}`}
    >
      <Popover.Root open={popoverOpen} onOpenChange={setPopoverOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={`${sideLabel} ${laneShort}: ${hero.name} — view builds`}
            title="Click for recommended build, spell & emblem"
            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-md text-left transition-colors hover:bg-[#131A2A]/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
          >
            <HeroAvatar
              hero={hero}
              preferredKind="squarehead"
              sizeClass="h-8 w-8"
            />
            <span className="truncate text-xs font-semibold text-[#F8FAFC] underline-offset-2 hover:underline">
              {hero.name}
            </span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            sideOffset={6}
            collisionPadding={12}
            className="z-50 max-h-[78dvh] w-72 overflow-y-auto rounded-xl border border-[#2A3650] bg-[#1B2438] p-2.5 text-xs text-[#F8FAFC] shadow-2xl"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-[#2A3650] pb-1.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{hero.name}</div>
                <div className="text-[11px] text-[#94A3B8]">
                  {sideLabel} · {getLaneLabel(effectiveLane, false)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPopoverOpen(false);
                  onClearSlot();
                }}
                className="min-h-[36px] shrink-0 rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-2 text-[11px] font-semibold text-[#FDA4AF] hover:bg-[#FB7185]/20"
              >
                Clear
              </button>
            </div>
            {popoverOpen && (
              <DraftSlotBuildPreview
                hero={hero}
                effectiveLane={effectiveLane}
                rankTier={rankTier}
                dataBasePath={dataBasePath}
                appBasePath={appBasePath}
                onViewFullBuilds={(h, lane) => {
                  setPopoverOpen(false);
                  onViewFullBuilds(h, lane);
                }}
                onCustomizeBuild={(q) => {
                  setPopoverOpen(false);
                  onCustomizeBuild(q);
                }}
              />
            )}
            <Popover.Arrow className="fill-[#2A3650]" />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <select
        aria-label={`Lane assignment for ${sideLabel} ${hero.name}`}
        value={assignedLane ?? ""}
        onChange={(e) => {
          const val = e.target.value;
          onChangeLane(val ? (val as LaneSlug) : null);
        }}
        className="max-w-[96px] shrink-0 rounded border border-[#2A3650] bg-[#131A2A] px-1.5 py-0.5 text-[11px] text-[#94A3B8] hover:text-[#F8FAFC]"
      >
        <option value="">
          Auto ({getLaneLabel(hero.primary_lane, true)})
        </option>
        {LANE_ORDER.map((l) => (
          <option key={l} value={l}>
            {getLaneLabel(l, true)}
          </option>
        ))}
      </select>
      <button
        ref={desktopChangeRef}
        type="button"
        onClick={(e) => onOpenPicker(e.currentTarget)}
        aria-label={`Change ${sideLabel} ${laneShort} hero`}
        className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg border border-[#2A3650] bg-[#131A2A] px-2 text-xs font-medium text-[#38BDF8] hover:border-[#38BDF8]"
      >
        Change
      </button>
      <button
        type="button"
        onClick={onClearSlot}
        aria-label={`Clear ${sideLabel} ${laneShort} slot`}
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#2A3650] bg-[#131A2A] text-[#94A3B8] hover:border-[#FB7185] hover:text-[#FDA4AF]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function DraftView({
  bundle,
  context,
  draft,
  dataBasePath = "./data/web",
  appBasePath = "./",
  onDraftChange,
  onBanLimitManualChange,
  onResetDraft,
  onOpenHeroBuilds,
  onOpenBuildLab,
  onOpenArmoryItems,
}: DraftViewProps) {
  const isDesktopSm = useIsDesktopSm();
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [restoreFocusEl, setRestoreFocusEl] = useState<HTMLElement | null>(
    null,
  );
  const [advisorTab, setAdvisorTab] = useState<"picks" | "bans" | "items">("picks");
  const [advisorLane, setAdvisorLane] = useState<LaneSlug | "all">("all");
  const [advisorFeedback, setAdvisorFeedback] = useState<string | null>(null);
  const [refCatalog, setRefCatalog] = useState<ReferenceCatalogBundle | null>(null);
  const [heroBuilds, setHeroBuilds] = useState<HeroBuildsBundle | null>(null);
  const [swapAllyId, setSwapAllyId] = useState<number | null>(null);

  useEffect(() => {
    if (advisorTab !== "items") return;
    let cancelled = false;
    if (!refCatalog) {
      loadReferenceCatalog(dataBasePath)
        .then((loaded) => {
          if (!cancelled) setRefCatalog(loaded);
        })
        .catch(() => {
          // Fallback metadata inside recommendCounterItems still renders cleanly offline.
        });
    }
    if (!heroBuilds) {
      loadHeroBuilds(dataBasePath)
        .then((loaded) => {
          if (!cancelled) setHeroBuilds(loaded);
        })
        .catch(() => {
          // Optional build swap helper degrades gracefully if builds fail to load.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [advisorTab, refCatalog, heroBuilds, dataBasePath]);

  const compact = useMemo(() => extractCompactTeams(draft), [draft]);

  const activeSwapAllyId = useMemo(() => {
    if (swapAllyId !== null && compact.allyIds.includes(swapAllyId)) {
      return swapAllyId;
    }
    return compact.allyIds[0] ?? null;
  }, [swapAllyId, compact.allyIds]);

  const swapSuggestions = useMemo(() => {
    if (activeSwapAllyId === null || !heroBuilds) return [];
    const allyHero = bundle.heroes[String(activeSwapAllyId)];
    if (!allyHero) return [];
    const allyIdx = compact.allyIds.indexOf(activeSwapAllyId);
    const rawLane = allyIdx >= 0 ? compact.allyLanes[allyIdx] : null;
    const allyLane =
      normalizeLaneSlug(rawLane) ?? normalizeLaneSlug(allyHero.primary_lane) ?? "gold";
    const fullBuild = heroBuilds.full_builds?.heroes?.[String(activeSwapAllyId)]?.[0];
    return suggestBuildSwapsForAlly(
      allyHero,
      allyLane,
      compact.enemyIds,
      bundle.heroes,
      fullBuild,
      heroBuilds,
      refCatalog,
      3,
    );
  }, [activeSwapAllyId, heroBuilds, compact, bundle.heroes, refCatalog]);

  const counterItemRecs = useMemo(
    () => recommendCounterItems(compact.enemyIds, bundle.heroes, refCatalog),
    [compact.enemyIds, bundle.heroes, refCatalog],
  );

  const evaluation = useMemo(
    () =>
      predictDraft(bundle, {
        allyIds: compact.allyIds,
        enemyIds: compact.enemyIds,
        rankTier: context.rank,
        daysWindow: context.days,
        allyLanes: compact.allyLanes,
        enemyLanes: compact.enemyLanes,
      }),
    [bundle, compact, context.rank, context.days],
  );

  const pickRecs = useMemo(
    () =>
      recommendPicks(bundle, {
        allyIds: compact.allyIds,
        enemyIds: compact.enemyIds,
        bannedIds: compact.activeBans,
        lane: advisorLane === "all" ? null : advisorLane,
        rankTier: context.rank,
        daysWindow: context.days,
        topN: 10,
        allyLanes: compact.allyLanes,
        enemyLanes: compact.enemyLanes,
      }),
    [bundle, compact, advisorLane, context.rank, context.days],
  );

  const banRecs = useMemo(
    () =>
      recommendBans(bundle, {
        allyIds: compact.allyIds,
        enemyIds: compact.enemyIds,
        bannedIds: compact.activeBans,
        enemySlotIds: draft.enemyIds,
        lane: advisorLane === "all" ? null : advisorLane,
        rankTier: context.rank,
        daysWindow: context.days,
        topN: 10,
      }),
    [bundle, compact, draft.enemyIds, advisorLane, context.rank, context.days],
  );

  const perSideBans = draft.banLimit / 2;
  const activeBans = compact.activeBans;
  const blueBansCount = activeBans.slice(0, perSideBans).length;
  const redBansCount = activeBans.slice(perSideBans, draft.banLimit).length;
  const bluePct = (evaluation.allyWinProb * 100).toFixed(1);
  const redPct = (evaluation.enemyWinProb * 100).toFixed(1);

  const pickerTitle = useMemo(() => {
    if (!pickerTarget) {
      return "Select Hero";
    }
    if (pickerTarget.kind === "ban") {
      const sideText = pickerTarget.banIdx < perSideBans ? "Blue" : "Red";
      return `Ban Hero (${sideText} Ban)`;
    }
    const sideText = pickerTarget.side === "ally" ? "Blue" : "Red";
    return `Pick ${sideText} ${getLaneLabel(pickerTarget.lane, true)}`;
  }, [pickerTarget, perSideBans]);

  const handleOpenSlotPicker = (
    side: "ally" | "enemy",
    slotIdx: number,
    lane: LaneSlug,
    allowHeroId: number | null,
    el: HTMLElement | null,
  ) => {
    setRestoreFocusEl(el);
    setPickerTarget({ kind: "pick", side, slotIdx, lane, allowHeroId });
    if (allowHeroId === null) {
      setAdvisorLane(lane);
    }
  };

  const handleOpenBanPicker = (
    banIdx: number,
    allowHeroId: number | null,
    el: HTMLElement | null,
  ) => {
    setRestoreFocusEl(el);
    setPickerTarget({ kind: "ban", banIdx, allowHeroId });
  };

  const handlePickerSelect = (heroId: number) => {
    if (!pickerTarget) {
      return;
    }
    if (pickerTarget.kind === "ban") {
      onDraftChange(setDraftBanSlot(draft, pickerTarget.banIdx, heroId));
    } else {
      onDraftChange(
        setDraftPickSlot(
          draft,
          pickerTarget.side,
          pickerTarget.slotIdx,
          heroId,
          pickerTarget.lane,
        ),
      );
    }
    setAdvisorFeedback(null);
  };

  const handleAdvisorAddPick = (heroId: number, fallbackLane: string) => {
    const preferredLane =
      advisorLane !== "all"
        ? advisorLane
        : (normalizeLaneSlug(fallbackLane) ?? undefined);
    const result = addHeroToDraft(draft, heroId, "ally", preferredLane);
    if (result.status === "added") {
      onDraftChange(result.draft);
      setAdvisorFeedback(null);
    } else {
      setAdvisorFeedback(result.message);
    }
  };

  const handleAdvisorBan = (heroId: number) => {
    const result = addHeroToDraft(draft, heroId, "ban");
    if (result.status === "added") {
      onDraftChange(result.draft);
      setAdvisorFeedback(null);
    } else {
      setAdvisorFeedback(result.message);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Draft Header */}
      <section
        aria-label="Draft Controls"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5 sm:px-3"
      >
        <div className="flex items-center gap-2">
          <Swords className="h-5 w-5 text-[#38BDF8]" aria-hidden="true" />
          <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#F8FAFC]">
            5v5 Draft Room
          </h1>
          <span className="hidden sm:inline-flex rounded-md border border-[#2A3650] bg-[#0B0F19] px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
            DRAFT
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="Ban limit"
            className="inline-flex rounded-lg border border-[#2A3650] bg-[#0B0F19] p-0.5"
          >
            {([6, 8, 10] as const).map((limit) => {
              const active = draft.banLimit === limit;
              return (
                <button
                  key={limit}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${limit} bans`}
                  onClick={() => onBanLimitManualChange(limit)}
                  className={`min-h-[44px] min-w-[44px] rounded-md px-2.5 text-xs font-bold tabular-nums transition-colors ${
                    active
                      ? "bg-[#FBBF24]/20 text-[#FBBF24]"
                      : "text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  {limit}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onDraftChange(swapDraftSides(draft))}
            aria-label="Swap Blue and Red sides"
            title="Swap Blue and Red sides"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-[#F8FAFC] transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8]"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              onResetDraft();
              setAdvisorFeedback(null);
            }}
            aria-label="Reset draft"
            title="Reset draft"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-[#94A3B8] transition-colors hover:border-[#FB7185] hover:text-[#FDA4AF]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Rank-Aware Stacked Ban Tray (< 640px stacked, >= 640px side-by-side) */}
      <section
        aria-label="Ban Tray"
        className="grid grid-cols-1 gap-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5 sm:grid-cols-2 sm:gap-3"
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#38BDF8]">
            <span>Blue Bans</span>
            <span className="tabular-nums text-[#94A3B8]">
              {blueBansCount}/{perSideBans}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {Array.from({ length: perSideBans }).map((_, idx) => {
              const banIdx = idx;
              const heroId = activeBans[banIdx] ?? null;
              const hero = heroId ? bundle.heroes[String(heroId)] : undefined;
              return (
                <BanSlotButton
                  key={banIdx}
                  banIdx={banIdx}
                  sideLabel="Blue"
                  sideDisplayIdx={idx + 1}
                  hero={hero}
                  onOpenPicker={(el) => handleOpenBanPicker(banIdx, heroId, el)}
                  onClearBan={() =>
                    onDraftChange(setDraftBanSlot(draft, banIdx, null))
                  }
                />
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#FDA4AF]">
            <span>Red Bans</span>
            <span className="tabular-nums text-[#94A3B8]">
              {redBansCount}/{perSideBans}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {Array.from({ length: perSideBans }).map((_, idx) => {
              const banIdx = perSideBans + idx;
              const heroId = activeBans[banIdx] ?? null;
              const hero = heroId ? bundle.heroes[String(heroId)] : undefined;
              return (
                <BanSlotButton
                  key={banIdx}
                  banIdx={banIdx}
                  sideLabel="Red"
                  sideDisplayIdx={idx + 1}
                  hero={hero}
                  onOpenPicker={(el) => handleOpenBanPicker(banIdx, heroId, el)}
                  onClearBan={() =>
                    onDraftChange(setDraftBanSlot(draft, banIdx, null))
                  }
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* Win Probability Gauge + 4-Way Edge Breakdown + Composition Warnings */}
      <section
        aria-label="Draft Win Probability"
        className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3"
      >
        <div className="flex items-center justify-between text-xs sm:text-sm font-bold">
          <span className="text-[#38BDF8] tabular-nums">
            BLUE (ALLY) {bluePct}%
          </span>
          <span className="sr-only" aria-live="polite">
            Blue win probability {bluePct}%
          </span>
          <span className="text-[#FDA4AF] tabular-nums">
            {redPct}% RED (ENEMY)
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Blue team win probability"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Number(bluePct)}
          className="flex h-3 w-full overflow-hidden rounded-full border border-[#2A3650] bg-[#FB7185]/70"
        >
          <div
            className="h-full bg-[#38BDF8] transition-all duration-300"
            style={{ width: `${bluePct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <EdgePill
            label="Meta"
            value={evaluation.metaEdge}
            description="Empirical Bayes smoothed win-rate log-odds across Blue vs Red heroes for the selected rank and timeframe."
          />
          <EdgePill
            label="Counter"
            value={evaluation.counterEdge}
            description="Pairwise antisymmetric matchup advantage (Blue counters Red minus Red counters Blue) with active slice overrides."
          />
          <EdgePill
            label="Synergy"
            value={evaluation.synergyEdge}
            description="Internal teammate synergy edge comparing pairwise ally duo scores on Blue vs Red."
          />
          <EdgePill
            label="Comp"
            value={evaluation.compEdge}
            description="Lane coverage & team balance score checking duplicate Gold/Jungle/Mid, Tank/Support frontline, CC, and physical/magic damage."
          />
        </div>

        {(evaluation.allyWarnings.length > 0 ||
          evaluation.enemyWarnings.length > 0) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {evaluation.allyWarnings.map((warning) => (
              <span
                key={`ally-${warning}`}
                className="inline-flex items-center gap-1 rounded-full border border-[#FBBF24]/40 bg-[#78350F]/40 px-2.5 py-1 text-[11px] font-semibold text-[#FEF3C7]"
              >
                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Blue: {warning}</span>
              </span>
            ))}
            {evaluation.enemyWarnings.map((warning) => (
              <span
                key={`enemy-${warning}`}
                className="inline-flex items-center gap-1 rounded-full border border-[#FB7185]/40 bg-[#881337]/40 px-2.5 py-1 text-[11px] font-semibold text-[#FDA4AF]"
              >
                <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Red: {warning}</span>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* 10-Slot Side-by-Side Flex Lane Board */}
      <section
        aria-label="10-Slot Draft Board"
        className="space-y-1.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2 sm:p-3"
      >
        <div className="grid grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wide sm:grid-cols-[minmax(0,1fr)_68px_minmax(0,1fr)]">
          <div className="text-[#38BDF8]">Blue (Ally)</div>
          <div className="text-center text-[#94A3B8]">Lane</div>
          <div className="text-right text-[#FDA4AF]">Red (Enemy)</div>
        </div>

        {LANE_ORDER.map((lane, idx) => {
          const allyId = draft.allyIds[idx];
          const enemyId = draft.enemyIds[idx];
          const allyHero = allyId ? bundle.heroes[String(allyId)] : undefined;
          const enemyHero = enemyId
            ? bundle.heroes[String(enemyId)]
            : undefined;

          return (
            <div
              key={lane}
              className="grid grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_68px_minmax(0,1fr)]"
            >
              <DraftTeamSlot
                side="ally"
                slotLane={lane}
                assignedLane={draft.allyLanes[idx]}
                hero={allyHero}
                isDesktopSm={isDesktopSm}
                rankTier={context.rank}
                dataBasePath={dataBasePath}
                appBasePath={appBasePath}
                onOpenPicker={(el) =>
                  handleOpenSlotPicker("ally", idx, lane, allyId, el)
                }
                onClearSlot={() =>
                  onDraftChange(setDraftPickSlot(draft, "ally", idx, null))
                }
                onChangeLane={(nextLane) =>
                  onDraftChange(setDraftSlotLane(draft, "ally", idx, nextLane))
                }
                onViewFullBuilds={(h, targetLane) => onOpenHeroBuilds?.(h, targetLane)}
                onCustomizeBuild={(q) => onOpenBuildLab?.(q)}
              />

              <div className="flex flex-col items-center justify-center gap-0.5 text-center">
                <LaneIcon
                  lane={lane}
                  manifest={bundle.manifest}
                  size={16}
                  className="text-[#94A3B8]"
                />
                <span className="text-[10px] font-semibold uppercase tracking-tight text-[#94A3B8]">
                  {getLaneLabel(lane, true)}
                </span>
              </div>

              <DraftTeamSlot
                side="enemy"
                slotLane={lane}
                assignedLane={draft.enemyLanes[idx]}
                hero={enemyHero}
                isDesktopSm={isDesktopSm}
                rankTier={context.rank}
                dataBasePath={dataBasePath}
                appBasePath={appBasePath}
                onOpenPicker={(el) =>
                  handleOpenSlotPicker("enemy", idx, lane, enemyId, el)
                }
                onClearSlot={() =>
                  onDraftChange(setDraftPickSlot(draft, "enemy", idx, null))
                }
                onChangeLane={(nextLane) =>
                  onDraftChange(setDraftSlotLane(draft, "enemy", idx, nextLane))
                }
                onViewFullBuilds={(h, targetLane) => onOpenHeroBuilds?.(h, targetLane)}
                onCustomizeBuild={(q) => onOpenBuildLab?.(q)}
              />
            </div>
          );
        })}
      </section>

      {/* Counter-Picks & Ban Threats Advisor (Radix Tabs) */}
      <section
        aria-label="Draft Advisor"
        className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3"
      >
        <Tabs.Root
          value={advisorTab}
          onValueChange={(val) => {
            setAdvisorTab(val as "picks" | "bans" | "items");
            setAdvisorFeedback(null);
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs.List
              aria-label="Advisor mode"
              className="inline-flex flex-wrap rounded-lg border border-[#2A3650] bg-[#0B0F19] p-0.5"
            >
              <Tabs.Trigger
                value="picks"
                className="min-h-[44px] rounded-md px-2.5 sm:px-3 text-xs font-semibold text-[#94A3B8] transition-colors data-[state=active]:bg-[#38BDF8]/15 data-[state=active]:text-[#38BDF8]"
              >
                Counter-Picks
              </Tabs.Trigger>
              <Tabs.Trigger
                value="bans"
                className="min-h-[44px] rounded-md px-2.5 sm:px-3 text-xs font-semibold text-[#94A3B8] transition-colors data-[state=active]:bg-[#FBBF24]/15 data-[state=active]:text-[#FBBF24]"
              >
                Ban Threats
              </Tabs.Trigger>
              <Tabs.Trigger
                value="items"
                className="min-h-[44px] rounded-md px-2.5 sm:px-3 text-xs font-semibold text-[#94A3B8] transition-colors data-[state=active]:bg-[#34D399]/15 data-[state=active]:text-[#34D399]"
              >
                Counter-Items
                {counterItemRecs.length > 0 && (
                  <span className="ml-1 rounded-full bg-[#34D399]/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#34D399]">
                    {counterItemRecs.length}
                  </span>
                )}
              </Tabs.Trigger>
            </Tabs.List>

            {advisorFeedback && (
              <span className="text-xs font-medium text-[#FBBF24]">
                {advisorFeedback}
              </span>
            )}
          </div>

          {/* Lane Filter Chips */}
          <div
            role="group"
            aria-label="Advisor lane filter"
            className="no-scrollbar mt-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            <button
              type="button"
              onClick={() => setAdvisorLane("all")}
              aria-pressed={advisorLane === "all"}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                advisorLane === "all"
                  ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                  : "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              <LaneIcon lane="all" manifest={bundle.manifest} size={14} />
              <span>All</span>
            </button>
            {LANE_ORDER.map((lane) => {
              const active = advisorLane === lane;
              return (
                <button
                  key={lane}
                  type="button"
                  onClick={() => setAdvisorLane(lane)}
                  aria-pressed={active}
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                      : "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  <LaneIcon lane={lane} manifest={bundle.manifest} size={14} />
                  <span>{getLaneLabel(lane, true)}</span>
                </button>
              );
            })}
          </div>

          <Tabs.Content value="picks" className="mt-2.5 space-y-2">
            {pickRecs.length === 0 ? (
              <div className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-4 text-center text-xs text-[#94A3B8]">
                No available pick recommendations for this lane filter.
              </div>
            ) : (
              pickRecs.map((rec, index) => {
                const hero = bundle.heroes[String(rec.heroId)];
                const deltaPct = rec.winProbDelta * 100;
                const deltaText = `${deltaPct >= 0 ? "+" : ""}${deltaPct.toFixed(1)}% ΔWin`;
                return (
                  <article
                    key={rec.heroId}
                    className="flex items-center gap-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5"
                  >
                    <span className="w-4 shrink-0 text-center text-xs font-mono-nums text-[#94A3B8]">
                      {index + 1}
                    </span>
                    <HeroAvatar
                      hero={hero}
                      preferredKind="squarehead"
                      sizeClass="h-9 w-9"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[#F8FAFC]">
                            {rec.heroName}
                          </span>
                          <TierBadge tier={rec.tier} />
                        </div>
                        <span
                          className={`shrink-0 text-xs font-mono-nums font-bold ${
                            deltaPct >= 0 ? "text-[#34D399]" : "text-[#FDA4AF]"
                          }`}
                        >
                          {deltaText}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#94A3B8]">
                        <span className="font-mono-nums">
                          Ctr {formatSigned(rec.avgCounterVsEnemies, 3)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-nums">
                          Syn {formatSigned(rec.avgSynergyWithAllies, 3)}
                        </span>
                        <ProvenanceBadge observed={rec.observed} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleAdvisorAddPick(rec.heroId, rec.primaryLane)
                      }
                      aria-label={`Pick ${rec.heroName} for Blue`}
                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8] transition-colors hover:bg-[#38BDF8]/25"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </article>
                );
              })
            )}
          </Tabs.Content>

          <Tabs.Content value="bans" className="mt-2.5 space-y-2">
            {banRecs.length === 0 ? (
              <div className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-4 text-center text-xs text-[#94A3B8]">
                No available ban recommendations for this lane filter.
              </div>
            ) : (
              banRecs.map((rec, index) => {
                const hero = bundle.heroes[String(rec.heroId)];
                return (
                  <article
                    key={rec.heroId}
                    className="flex items-center gap-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5"
                  >
                    <span className="w-4 shrink-0 text-center text-xs font-mono-nums text-[#94A3B8]">
                      {index + 1}
                    </span>
                    <HeroAvatar
                      hero={hero}
                      preferredKind="squarehead"
                      sizeClass="h-9 w-9"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[#F8FAFC]">
                            {rec.heroName}
                          </span>
                          <TierBadge tier={rec.tier} />
                        </div>
                        <span className="shrink-0 text-xs font-mono-nums font-bold text-[#FBBF24]">
                          Threat {rec.banScore.toFixed(1)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#94A3B8]">
                        <span className="font-mono-nums">
                          Cst {(rec.contestRate * 100).toFixed(0)}%
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-nums">
                          vs Ally {formatSigned(rec.avgCounterVsAllies, 3)}
                        </span>
                        <ProvenanceBadge observed={rec.observed} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdvisorBan(rec.heroId)}
                      aria-label={`Ban ${rec.heroName}`}
                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#FBBF24]/50 bg-[#FBBF24]/15 px-2 text-xs font-semibold text-[#FBBF24] transition-colors hover:bg-[#FBBF24]/25"
                    >
                      <Ban className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </article>
                );
              })
            )}
          </Tabs.Content>
          <Tabs.Content value="items" className="mt-2.5 space-y-2">
            {counterItemRecs.length === 0 ? (
              <div className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-4 text-center text-xs text-[#94A3B8]">
                Pick one or more Red (Enemy) heroes to get targeted counter-item
                suggestions (anti-heal, HP-shred, magic/physical defense).
              </div>
            ) : (
              <>
                {compact.allyIds.length > 0 && heroBuilds && (
                  <div className="space-y-2 rounded-xl border border-[#38BDF8]/35 bg-[#0B0F19] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-[#38BDF8]">
                        Draft-Aware Build Swaps
                      </span>
                      <span className="rounded border border-[#FBBF24]/40 bg-[#78350F]/25 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#FEF3C7]">
                        Rule-Based Suggestion
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select ally for build swaps">
                      {compact.allyIds.map((hid) => {
                        const h = bundle.heroes[String(hid)];
                        if (!h) return null;
                        const active = hid === activeSwapAllyId;
                        return (
                          <button
                            key={hid}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSwapAllyId(hid)}
                            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                              active
                                ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                                : "border-[#2A3650] bg-[#131A2A] text-[#CBD5E1] hover:border-[#38BDF8]/60"
                            }`}
                          >
                            <HeroAvatar hero={h} preferredKind="squarehead" sizeClass="h-5 w-5" />
                            <span>{h.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {swapSuggestions.length === 0 ? (
                      <p className="text-[11px] text-[#94A3B8]">
                        No extra swaps needed for this matchup yet.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {swapSuggestions.map((sw) => (
                          <div
                            key={`${activeSwapAllyId}-${sw.targetItem.equipId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A3650] bg-[#131A2A] p-2 text-[11px]"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              {sw.status === "covered" ? (
                                <div className="font-semibold text-[#34D399]">
                                  ✓ Already covered: {sw.targetItem.name}
                                </div>
                              ) : (
                                <div className="text-[#F8FAFC]">
                                  <span className="font-semibold text-[#94A3B8]">
                                    Swap {sw.replaceItem?.name ?? `Slot ${(sw.replaceIndex ?? 0) + 1}`}
                                  </span>{" "}
                                  →{" "}
                                  <span className="font-bold text-[#34D399]">
                                    {sw.targetItem.name}
                                  </span>
                                </div>
                              )}
                              <div className="text-[10px] text-[#94A3B8]">
                                {sw.targetItem.tag} · vs {sw.reasons.join(", ")}
                              </div>
                            </div>
                            {sw.status === "swap" && sw.buildQuery && (
                              <a
                                href={`${appBasePath}build/${sw.buildQuery}`}
                                onClick={(e) => {
                                  if (!onOpenBuildLab) return;
                                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                  e.preventDefault();
                                  onOpenBuildLab(sw.buildQuery!);
                                }}
                                className="inline-flex min-h-[36px] shrink-0 items-center rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2 text-[10px] font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
                              >
                                Test in Build Lab →
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[11px] text-[#94A3B8]">
                  <span>
                    Official item passives recommended against locked Red team.
                  </span>
                  {onOpenArmoryItems && (
                    <a
                      href={`${appBasePath}armory/items/`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        onOpenArmoryItems();
                      }}
                      className="font-semibold text-[#38BDF8] hover:underline"
                    >
                      Browse all items →
                    </a>
                  )}
                </div>
                {counterItemRecs.map((rec) => (
                  <article
                    key={rec.equipId}
                    className="flex items-start gap-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5"
                  >
                    <RefIcon
                      localPath={rec.icon}
                      iconUrl={rec.iconUrl}
                      alt={rec.name}
                      appBasePath={appBasePath}
                      className="h-10 w-10"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#F8FAFC]">
                            {rec.name}
                          </span>
                          <span className="rounded border border-[#34D399]/35 bg-[#064E3B]/40 px-1.5 py-0.5 text-[10px] font-semibold text-[#34D399]">
                            {rec.tag}
                          </span>
                        </div>
                        {rec.gold !== null && (
                          <span className="font-mono-nums text-xs font-semibold text-[#FBBF24]">
                            {rec.gold.toLocaleString("en-US")}g
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] leading-snug text-[#CBD5E1]">
                        {rec.passiveSummary}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#94A3B8]">
                        <span>
                          vs <strong className="text-[#FDA4AF]">{rec.reasons.join(", ")}</strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Best for: {rec.recommendedFor}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </>
            )}
          </Tabs.Content>
        </Tabs.Root>
      </section>

      <HeroPickerDialog
        open={pickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPickerTarget(null);
          }
        }}
        title={pickerTitle}
        bundle={bundle}
        draft={draft}
        rankTier={context.rank}
        daysWindow={context.days}
        initialLane={
          pickerTarget?.kind === "pick" ? pickerTarget.lane : "all"
        }
        allowHeroId={pickerTarget?.allowHeroId ?? null}
        restoreFocusEl={restoreFocusEl}
        onSelectHero={handlePickerSelect}
      />
    </div>
  );
}
