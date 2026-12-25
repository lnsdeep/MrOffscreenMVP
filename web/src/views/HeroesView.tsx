import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import {
  AlertTriangle,
  ArrowLeft,
  RefreshCw,
  Search,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddToDraftPopover } from "../components/AddToDraftPopover";
import { HeroAvatar } from "../components/HeroAvatar";
import { HeroBuildsSection } from "../components/HeroBuildsSection";
import { LaneIcon } from "../components/LaneIcon";
import { ProvenanceBadge } from "../components/ProvenanceBadge";
import { TierBadge } from "../components/TierBadge";
import { filterAndRankHeroes } from "../data/heroSearch";
import { getLaneLabel, LANE_ORDER, normalizeLaneSlug } from "../data/lanes";
import {
  getMatrixScore,
  getTierLookupMap,
  loadHeroBuilds,
  loadHeroDetails,
} from "../data/loader";
import type {
  AppRoute,
  BootBundle,
  ContextState,
  DraftState,
  HeroBuildsBundle,
  HeroDetailRecord,
  HeroDetailsBundle,
  HeroRecord,
  HeroRelation,
  HeroSkill,
  LaneSlug,
  TierLetter,
  TierRow,
} from "../data/types";
import {
  isHeroInDraft,
  type DraftInsertResult,
  type DraftInsertTarget,
} from "../state/persistence";
import { heroSlug } from "../state/router";

interface HeroesViewProps {
  bundle: BootBundle;
  context: ContextState;
  draft: DraftState;
  dataBasePath: string;
  appBasePath?: string;
  initialHeroSlug?: string | null;
  initialFocusSection?: "builds" | null;
  initialBuildLane?: LaneSlug | null;
  onAddToDraft: (
    heroId: number,
    target: DraftInsertTarget,
    preferredLane?: string,
  ) => DraftInsertResult;
  onNavigate: (route: AppRoute) => void;
  onCustomizeBuild?: (query: string) => void;
}

interface MatchupEntry {
  heroId: number;
  score: number;
  observed: boolean;
}

const ABILITY_META = [
  { label: "Durability", barClass: "bg-[#34D399]" },
  { label: "Offense", barClass: "bg-[#FB7185]" },
  { label: "Control", barClass: "bg-[#38BDF8]" },
  { label: "Difficulty", barClass: "bg-[#FBBF24]" },
] as const;

const STAT_TOKEN_MAP: Record<string, string> = {
  "<1005>": "Max HP",
  "<1020>": "Physical Attack",
  "<1030>": "Magic Power",
  "<1060>": "Physical Defense",
  "<1070>": "Magic Defense",
  "<1997>": "HP",
  "<1998>": "Lost HP",
  "<1999>": "Hybrid Defense",
};

export function formatSkillDescription(rawDesc: string): string {
  if (!rawDesc) {
    return "";
  }
  let cleaned = rawDesc.replace(/<\/?font\b[^>]*>/gi, "");
  for (const [token, label] of Object.entries(STAT_TOKEN_MAP)) {
    cleaned = cleaned.split(token).join(label);
  }
  return cleaned
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getSkillTabLabel(
  skill: HeroSkill,
  maxFormIdx: number,
  formSlotCounts: Map<number, number>,
): string {
  const parts = skill.index.split(".");
  const formNum = Number.parseInt(parts[0] ?? "0", 10);
  const slotNum = Number.parseInt(parts[1] ?? "0", 10);
  const safeForm = Number.isFinite(formNum) ? formNum : 0;
  const safeSlot = Number.isFinite(slotNum) ? slotNum : 0;
  const slotsInForm = formSlotCounts.get(safeForm) ?? 4;

  let slotLabel = `S${safeSlot}`;
  if (safeSlot === 0) {
    slotLabel = "Passive";
  } else if (
    maxFormIdx === 0 &&
    safeForm === 0 &&
    slotsInForm >= 4 &&
    safeSlot === slotsInForm - 1
  ) {
    slotLabel = "Ult";
  }

  if (maxFormIdx > 0) {
    return `F${safeForm + 1} · ${slotLabel}`;
  }
  return slotLabel;
}

function formatSignedLift(val: number): string {
  const sign = val > 0 ? "+" : "";
  const pct = (val * 100).toFixed(1);
  const pctSign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(3)} (${pctSign}${pct}%)`;
}

function useIsDesktopLg(): boolean {
  const [isLg, setIsLg] = useState(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }
    return window.matchMedia("(min-width: 1024px)").matches;
  });

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setIsLg(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isLg;
}

function SkillIcon({ url, name }: { url: string; name: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-xs font-bold text-[#94A3B8]">
        {name.slice(0, 2).toUpperCase() || "SK"}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-10 w-10 shrink-0 rounded-lg border border-[#2A3650] bg-[#1B2438] object-cover"
    />
  );
}

interface HeroDetailContentProps {
  bundle: BootBundle;
  context: ContextState;
  draft: DraftState;
  hero: HeroRecord;
  tierRow: TierRow | undefined;
  detail: HeroDetailRecord | undefined;
  detailsLoading: boolean;
  detailsError: string | null;
  builds: HeroBuildsBundle | null;
  buildsLoading: boolean;
  buildsError: string | null;
  appBasePath: string;
  focusSection?: "builds" | null;
  preferredBuildLane?: string | null;
  onRetryDetails: () => void;
  onRetryBuilds: () => void;
  onSelectHero: (heroId: number) => void;
  onAddToDraft: (
    heroId: number,
    target: DraftInsertTarget,
    preferredLane?: string,
  ) => DraftInsertResult;
  onNavigate: (route: AppRoute) => void;
  onCustomizeBuild?: (query: string) => void;
}

function HeroDetailContent({
  bundle,
  context,
  draft,
  hero,
  tierRow,
  detail,
  detailsLoading,
  detailsError,
  builds,
  buildsLoading,
  buildsError,
  appBasePath,
  focusSection = null,
  preferredBuildLane = null,
  onRetryDetails,
  onRetryBuilds,
  onSelectHero,
  onAddToDraft,
  onNavigate,
  onCustomizeBuild,
}: HeroDetailContentProps) {
  const [matchupTab, setMatchupTab] = useState<
    "counters" | "counteredBy" | "synergies"
  >("counters");
  const [activeSkillIdx, setActiveSkillIdx] = useState<string>("");
  const matchupsRef = useRef<HTMLElement>(null);
  const buildsRef = useRef<HTMLDivElement>(null);
  const skillsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (focusSection === "builds" && buildsRef.current) {
      const id = window.setTimeout(() => {
        buildsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [hero.id, focusSection]);

  const sliceKey = `${context.rank}:${context.days}`;
  const tier = (tierRow?.tier ?? "B") as TierLetter;
  const rankLabel = bundle.manifest.rank_labels[context.rank] ?? context.rank;

  useEffect(() => {
    setMatchupTab("counters");
  }, [hero.id]);

  useEffect(() => {
    if (detail?.skills?.length) {
      setActiveSkillIdx(detail.skills[0].index);
    } else {
      setActiveSkillIdx("");
    }
  }, [hero.id, detail]);

  const matchups = useMemo(() => {
    const counters: MatchupEntry[] = [];
    const directCounteredBy: MatchupEntry[] = [];
    const teamwideThreats: MatchupEntry[] = [];
    const counteredBy: MatchupEntry[] = [];
    const synergies: MatchupEntry[] = [];
    const heroLaneSet = new Set(
      hero.lanes.map((l) => normalizeLaneSlug(l) ?? l.trim().toLowerCase()),
    );

    for (const otherId of bundle.matrices.hero_ids) {
      if (otherId === hero.id) {
        continue;
      }
      const other = bundle.heroes[String(otherId)];
      const sameLane = other
        ? other.lanes.some((l) =>
            heroLaneSet.has(normalizeLaneSlug(l) ?? l.trim().toLowerCase()),
          )
        : false;
      const cRes = getMatrixScore(
        bundle.matrices,
        "counter",
        hero.id,
        otherId,
        sliceKey,
      );
      if (cRes.score > 0) {
        counters.push({
          heroId: otherId,
          score: cRes.score,
          observed: cRes.observed,
        });
      } else if (cRes.score < 0) {
        const entry = {
          heroId: otherId,
          score: cRes.score,
          observed: cRes.observed,
        };
        counteredBy.push(entry);
        if (sameLane) {
          directCounteredBy.push(entry);
        } else {
          teamwideThreats.push(entry);
        }
      }

      const sAB = getMatrixScore(
        bundle.matrices,
        "synergy",
        hero.id,
        otherId,
        sliceKey,
      );
      const sBA = getMatrixScore(
        bundle.matrices,
        "synergy",
        otherId,
        hero.id,
        sliceKey,
      );
      const synScore =
        !sAB.overridden && sBA.overridden ? sBA.score : sAB.score;
      const synObserved = sAB.observed || sBA.observed;
      if (synScore > 0) {
        synergies.push({
          heroId: otherId,
          score: synScore,
          observed: synObserved,
        });
      }
    }

    counters.sort((a, b) => b.score - a.score || a.heroId - b.heroId);
    counteredBy.sort((a, b) => a.score - b.score || a.heroId - b.heroId);
    directCounteredBy.sort((a, b) => a.score - b.score || a.heroId - b.heroId);
    teamwideThreats.sort((a, b) => a.score - b.score || a.heroId - b.heroId);
    synergies.sort((a, b) => b.score - a.score || a.heroId - b.heroId);

    return {
      counters: counters.slice(0, 10),
      counteredBy: counteredBy.slice(0, 10),
      directCounteredBy: directCounteredBy.slice(0, 6),
      teamwideThreats: teamwideThreats.slice(0, 4),
      synergies: synergies.slice(0, 10),
    };
  }, [bundle.matrices, bundle.heroes, hero.id, hero.lanes, sliceKey]);

  const skillLabelMeta = useMemo(() => {
    const skills = detail?.skills ?? [];
    let maxForm = 0;
    const counts = new Map<number, number>();
    for (const s of skills) {
      const formNum = Number.parseInt(s.index.split(".")[0] ?? "0", 10);
      const safeForm = Number.isFinite(formNum) ? formNum : 0;
      if (safeForm > maxForm) {
        maxForm = safeForm;
      }
      counts.set(safeForm, (counts.get(safeForm) ?? 0) + 1);
    }
    return { maxForm, counts };
  }, [detail]);

  const renderMatchupList = (items: MatchupEntry[], emptyText: string) => {
    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3 text-center text-xs text-[#94A3B8]">
          {emptyText}
        </div>
      );
    }
    return (
      <div className="space-y-1.5">
        {items.map((item, idx) => {
          const target = bundle.heroes[String(item.heroId)];
          const isPositive = item.score >= 0;
          const targetHref = target
            ? `${appBasePath}heroes/${heroSlug(target.name)}/`
            : `${appBasePath}heroes/`;
          return (
            <a
              key={item.heroId}
              href={targetHref}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                  return;
                }
                e.preventDefault();
                onSelectHero(item.heroId);
              }}
              className="flex min-h-[44px] w-full flex-col gap-1 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5 text-left transition-colors hover:border-[#38BDF8] hover:bg-[#1B2438]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-5 shrink-0 font-mono-nums text-xs text-[#94A3B8]">
                    {idx + 1}.
                  </span>
                  <HeroAvatar
                    hero={target}
                    preferredKind="squarehead"
                    sizeClass="h-8 w-8"
                  />
                  <span className="min-w-0 truncate text-sm font-semibold text-[#F8FAFC]">
                    {target?.name ?? `Hero #${item.heroId}`}
                  </span>
                </div>
                <span
                  className={`shrink-0 font-mono-nums text-xs font-bold ${
                    isPositive ? "text-[#34D399]" : "text-[#FDA4AF]"
                  }`}
                >
                  {formatSignedLift(item.score)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pl-7">
                <ProvenanceBadge observed={item.observed} />
                {target && (
                  <span className="truncate text-[11px] text-[#94A3B8]">
                    {getLaneLabel(target.primary_lane, true)} ·{" "}
                    {target.roles.join("/")}
                  </span>
                )}
              </div>
            </a>
          );
        })}
      </div>
    );
  };

  const renderRelationGroup = (
    title: string,
    items: HeroRelation[] | undefined,
    toneClass: string,
  ) => {
    if (!items || items.length === 0) {
      return null;
    }
    return (
      <div className="space-y-1.5">
        <h4 className={`text-xs font-semibold uppercase tracking-wide ${toneClass}`}>
          {title}
        </h4>
        <div className="flex flex-wrap gap-1.5">
          {items.map((rel) => {
            const target = bundle.heroes[String(rel.target_id)];
            return (
              <button
                key={`${title}-${rel.target_id}`}
                type="button"
                onClick={() => onSelectHero(rel.target_id)}
                title={rel.desc || target?.name || `Hero #${rel.target_id}`}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 py-1.5 text-left text-xs font-semibold text-[#F8FAFC] transition-colors hover:border-[#38BDF8] hover:bg-[#1B2438]"
              >
                <HeroAvatar
                  hero={target}
                  preferredKind="squarehead"
                  sizeClass="h-7 w-7"
                />
                <span className="truncate max-w-[140px]">
                  {target?.name ?? `Hero #${rel.target_id}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const hasRelations =
    Boolean(detail?.relations?.strong?.length) ||
    Boolean(detail?.relations?.weak?.length) ||
    Boolean(detail?.relations?.assist?.length);
  const hasCombos = Boolean(detail?.combos && detail.combos.length > 0);
  const observedCounterCount = useMemo(() => {
    const ids = bundle.matrices.hero_ids;
    let count = 0;
    for (const oppId of ids) {
      if (oppId === hero.id) continue;
      if (getMatrixScore(bundle.matrices, "counter", hero.id, oppId, sliceKey).observed) {
        count += 1;
      }
    }
    return count;
  }, [bundle.matrices, hero.id, sliceKey]);
  const isLowDataHero = observedCounterCount < 15;
  const resolvedSkillTab =
    detail?.skills?.some((s) => s.index === activeSkillIdx)
      ? activeSkillIdx
      : (detail?.skills?.[0]?.index ?? "");

  return (
    <div className="space-y-4">
      {/* Eager Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <HeroAvatar
            hero={hero}
            preferredKind="head"
            sizeClass="h-16 w-16 sm:h-20 sm:w-20"
            lazy={false}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-bold text-[#F8FAFC]">
                {hero.name}
              </h2>
              <TierBadge tier={tier} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#94A3B8]">
              <span className="inline-flex items-center gap-1 rounded border border-[#2A3650] bg-[#0B0F19] px-1.5 py-0.5 text-[#F8FAFC]">
                <LaneIcon
                  lane={normalizeLaneSlug(hero.primary_lane) ?? "all"}
                  manifest={bundle.manifest}
                  size={13}
                />
                <span>{getLaneLabel(hero.primary_lane, false)}</span>
              </span>
              <span>{hero.roles.join(" / ")}</span>
            </div>
            {hero.speciality.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {hero.speciality.map((sp) => (
                  <span
                    key={sp}
                    className="rounded-full border border-[#2A3650] bg-[#1B2438] px-2 py-0.5 text-[11px] font-medium text-[#CBD5E1]"
                  >
                    {sp}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <AddToDraftPopover
          hero={hero}
          inDraft={isHeroInDraft(draft, hero.id)}
          onAdd={onAddToDraft}
          onNavigate={onNavigate}
          alwaysShowLabel
          buttonLabel="Add to Draft"
        />
      </div>

      {/* Quick-jump section pills */}
      <div
        role="navigation"
        aria-label="Jump to hero section"
        className="flex flex-wrap gap-1.5"
      >
        <button
          type="button"
          onClick={() => matchupsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="min-h-[44px] rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 text-xs font-semibold text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#38BDF8]"
        >
          Matchups
        </button>
        <button
          type="button"
          onClick={() => buildsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="min-h-[44px] rounded-lg border border-[#FBBF24]/40 bg-[#78350F]/20 px-3 text-xs font-semibold text-[#FEF3C7] hover:border-[#FBBF24]"
        >
          Builds &amp; Spells
        </button>
        <button
          type="button"
          onClick={() => skillsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="min-h-[44px] rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 text-xs font-semibold text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#38BDF8]"
        >
          Skills &amp; Lore
        </button>
      </div>

      {/* Eager Tier Stats Strip */}
      <section aria-label="Meta Stats">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5">
            <div className="text-[11px] font-medium text-[#94A3B8]">
              Meta Score
            </div>
            <div className="font-mono-nums text-base font-bold text-[#38BDF8]">
              {tierRow ? tierRow.meta_score.toFixed(1) : "—"}
            </div>
            <div className="text-[11px] text-[#94A3B8]">
              {tierRow ? `Rank #${tierRow.meta_rank}` : "Unranked"}
            </div>
          </div>

          <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5">
            <div className="text-[11px] font-medium text-[#94A3B8]">
              Win Rate
            </div>
            <div className="font-mono-nums text-base font-bold text-[#F8FAFC]">
              {tierRow
                ? `${(tierRow.smoothed_win_rate * 100).toFixed(1)}%`
                : "—"}
            </div>
            <div className="font-mono-nums text-[11px] text-[#94A3B8]">
              Raw {tierRow ? `${(tierRow.win_rate * 100).toFixed(1)}%` : "—"}
            </div>
          </div>

          <div
            className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5"
            title={
              tierRow
                ? `Match Presence (10× Pick Share): ${(tierRow.match_presence * 100).toFixed(2)}% | Raw Pick Share: ${(tierRow.pick_rate * 100).toFixed(2)}%`
                : undefined
            }
          >
            <div className="text-[11px] font-medium text-[#94A3B8]">
              Match Pres.
            </div>
            <div className="font-mono-nums text-base font-bold text-[#F8FAFC]">
              {tierRow
                ? `${(tierRow.match_presence * 100).toFixed(1)}%`
                : "—"}
            </div>
            <div className="font-mono-nums text-[11px] text-[#94A3B8]">
              Share {tierRow ? `${(tierRow.pick_rate * 100).toFixed(2)}%` : "—"}
            </div>
          </div>

          <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5">
            <div className="text-[11px] font-medium text-[#94A3B8]">
              Ban / Contest
            </div>
            <div className="font-mono-nums text-base font-bold text-[#FBBF24]">
              {tierRow ? `${(tierRow.ban_rate * 100).toFixed(1)}%` : "—"}
            </div>
            <div className="font-mono-nums text-[11px] text-[#94A3B8]">
              Cst {tierRow ? `${(tierRow.contest_rate * 100).toFixed(1)}%` : "—"}
            </div>
          </div>
        </div>
      </section>

      {/* Eager Kit Ratings */}
      <section aria-label="Kit Ratings" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#94A3B8]">
            Kit Ratings
          </h3>
          <span className="text-[11px] text-[#94A3B8]">Official Attributes</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ABILITY_META.map((meta, idx) => {
            const val = hero.ability[idx] ?? 0;
            const clamped = Math.min(100, Math.max(0, val));
            return (
              <div
                key={meta.label}
                className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2"
              >
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[#94A3B8]">{meta.label}</span>
                  <span className="font-mono-nums font-bold text-[#F8FAFC]">
                    {val}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1B2438]">
                  <div
                    className={`h-full rounded-full ${meta.barClass}`}
                    style={{ width: `${clamped}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {hero.skill_tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {hero.skill_tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-[#2A3650] bg-[#0B0F19] px-2 py-0.5 text-[11px] font-medium text-[#94A3B8]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Eager Top 10 Matchups */}
      <section ref={matchupsRef} aria-label="Top Matchups" className="space-y-2 scroll-mt-4">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#94A3B8]">
            <Swords className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span>
              Matchups ({rankLabel} · {context.days}d)
            </span>
          </h3>
        </div>

        {isLowDataHero && (
          <p className="rounded-lg border border-[#FBBF24]/30 bg-[#78350F]/15 px-2.5 py-1.5 text-[11px] leading-snug text-[#FEF3C7]">
            New / low-data hero ({observedCounterCount} observed matchups) — numbers lean on kit
            estimates. Check{" "}
            <span className="font-semibold">Official Hero Relations</span> below for designer
            tips!
          </p>
        )}

        <Tabs.Root
          value={matchupTab}
          onValueChange={(v) =>
            setMatchupTab(v as "counters" | "counteredBy" | "synergies")
          }
        >
          <Tabs.List
            aria-label="Matchup categories"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-1"
          >
            <Tabs.Trigger
              value="counters"
              className="min-h-[44px] rounded-lg px-2 text-xs font-semibold text-[#94A3B8] transition-colors data-[state=active]:bg-[#064E3B]/50 data-[state=active]:text-[#34D399]"
            >
              Counters
            </Tabs.Trigger>
            <Tabs.Trigger
              value="counteredBy"
              className="min-h-[44px] rounded-lg px-2 text-xs font-semibold text-[#94A3B8] transition-colors data-[state=active]:bg-[#881337]/50 data-[state=active]:text-[#FDA4AF]"
            >
              Countered By
            </Tabs.Trigger>
            <Tabs.Trigger
              value="synergies"
              className="min-h-[44px] rounded-lg px-2 text-xs font-semibold text-[#94A3B8] transition-colors data-[state=active]:bg-[#38BDF8]/15 data-[state=active]:text-[#38BDF8]"
            >
              Best Synergies
            </Tabs.Trigger>
          </Tabs.List>

          <Tabs.Content value="counters" className="mt-2">
            {renderMatchupList(
              matchups.counters,
              "No positive counter edges found for this slice.",
            )}
          </Tabs.Content>
          <Tabs.Content value="counteredBy" className="mt-2 space-y-3">
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[#FDA4AF]">
                Direct Lane Counters
              </h4>
              {renderMatchupList(
                matchups.directCounteredBy,
                "No direct lane counter edges found for this slice.",
              )}
            </div>
            {matchups.teamwideThreats.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
                  Teamwide Threats (Cross-Lane)
                </h4>
                {renderMatchupList(
                  matchups.teamwideThreats,
                  "No cross-lane threat edges found.",
                )}
              </div>
            )}
          </Tabs.Content>
          <Tabs.Content value="synergies" className="mt-2">
            {renderMatchupList(
              matchups.synergies,
              "No positive synergy edges found for this slice.",
            )}
          </Tabs.Content>
        </Tabs.Root>
      </section>

      {/* Lazy hero_builds.min.json Section (mlbbcore.com builds mapped to official refs) */}
      <div ref={buildsRef} className="scroll-mt-4">
        <HeroBuildsSection
          heroId={hero.id}
          heroName={hero.name}
          preferredLane={preferredBuildLane || hero.primary_lane}
          rankTier={context.rank}
          rankLabel={rankLabel}
          appBasePath={appBasePath}
          builds={builds}
          loading={buildsLoading}
          error={buildsError}
          onRetry={onRetryBuilds}
          onCustomizeBuild={onCustomizeBuild}
        />
      </div>

      {/* Lazy hero_details.min.json Sections */}
      <section ref={skillsRef} aria-label="Hero Kit & Lore Details" className="space-y-3 scroll-mt-4">
        {detailsLoading && !detail && (
          <div
            aria-busy="true"
            aria-label="Loading hero kit details"
            className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
          >
            <div className="h-4 w-36 rounded bg-[#1B2438] animate-pulse" />
            <div className="h-14 rounded-lg bg-[#1B2438] animate-pulse" />
            <div className="flex gap-1.5">
              <div className="h-10 w-16 rounded-lg bg-[#1B2438] animate-pulse" />
              <div className="h-10 w-16 rounded-lg bg-[#1B2438] animate-pulse" />
              <div className="h-10 w-16 rounded-lg bg-[#1B2438] animate-pulse" />
            </div>
            <div className="h-24 rounded-lg bg-[#1B2438] animate-pulse" />
          </div>
        )}

        {detailsError && !detail && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FB7185]/40 bg-[#881337]/20 p-3 text-xs text-[#FDA4AF]"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Failed to load hero skills &amp; lore: {detailsError}
              </span>
            </div>
            <button
              type="button"
              onClick={onRetryDetails}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#FB7185]/60 bg-[#1B2438] px-3 font-semibold text-[#F8FAFC] hover:border-[#38BDF8]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {detail && (
          <>
            {detail.story && (
              <section aria-label="Hero Lore" className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#94A3B8]">
                  Lore
                </h3>
                <p className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3 text-xs leading-relaxed text-[#CBD5E1]">
                  {detail.story}
                </p>
              </section>
            )}

            {detail.skills.length > 0 && (
              <section aria-label="Hero Skills" className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#94A3B8]">
                  Skills ({detail.skills.length})
                </h3>
                <Tabs.Root
                  value={resolvedSkillTab}
                  onValueChange={setActiveSkillIdx}
                >
                  <Tabs.List
                    aria-label="Hero skills list"
                    className="flex flex-wrap gap-1.5"
                  >
                    {detail.skills.map((skill) => (
                      <Tabs.Trigger
                        key={skill.index}
                        value={skill.index}
                        title={skill.name}
                        className="min-h-[44px] rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-xs font-semibold text-[#94A3B8] transition-colors hover:text-[#F8FAFC] data-[state=active]:border-[#38BDF8] data-[state=active]:bg-[#38BDF8]/15 data-[state=active]:text-[#38BDF8]"
                      >
                        {getSkillTabLabel(
                          skill,
                          skillLabelMeta.maxForm,
                          skillLabelMeta.counts,
                        )}
                      </Tabs.Trigger>
                    ))}
                  </Tabs.List>

                  {detail.skills.map((skill) => {
                    const cleanDesc = formatSkillDescription(skill.desc);
                    return (
                      <Tabs.Content
                        key={skill.index}
                        value={skill.index}
                        className="mt-2 space-y-2 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
                      >
                        <div className="flex items-start gap-2.5">
                          <SkillIcon url={skill.icon_url} name={skill.name} />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-sm font-bold text-[#F8FAFC]">
                              {skill.name}
                            </div>
                            {(skill.cd || skill.cost) && (
                              <div className="font-mono-nums text-[11px] text-[#38BDF8]">
                                {[skill.cd, skill.cost]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            )}
                            {skill.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {skill.tags.map((tag) => (
                                  <span
                                    key={`${skill.index}-${tag}`}
                                    className="rounded bg-[#1B2438] px-1.5 py-0.5 text-[11px] font-medium text-[#CBD5E1]"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        <p className="whitespace-pre-line text-xs leading-relaxed text-[#CBD5E1]">
                          {cleanDesc}
                        </p>
                      </Tabs.Content>
                    );
                  })}
                </Tabs.Root>
              </section>
            )}

            {hasRelations && (
              <section
                aria-label="Official Relations"
                className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
              >
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#94A3B8]">
                  Official Hero Relations
                </h3>
                {renderRelationGroup(
                  "Strong Against",
                  detail.relations.strong,
                  "text-[#34D399]",
                )}
                {renderRelationGroup(
                  "Weak Against",
                  detail.relations.weak,
                  "text-[#FDA4AF]",
                )}
                {renderRelationGroup(
                  "Assist With",
                  detail.relations.assist,
                  "text-[#38BDF8]",
                )}
              </section>
            )}

            {hasCombos && (
              <section
                aria-label="Skill Combos"
                className="space-y-2 rounded-xl border border-[#FBBF24]/40 bg-[#0B0F19] p-3"
              >
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#FBBF24]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Skill Combos</span>
                </h3>
                <div className="space-y-2">
                  {detail.combos.map((combo) => (
                    <div
                      key={combo.combo_id}
                      className="space-y-1 rounded-lg border border-[#2A3650] bg-[#131A2A] p-2.5"
                    >
                      <div className="text-xs font-bold text-[#F8FAFC]">
                        {combo.title}
                      </div>
                      {(combo.steps && combo.steps.length > 0) || combo.skill_ids.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1 py-0.5">
                          {(combo.steps && combo.steps.length > 0
                            ? combo.steps
                            : combo.skill_ids.map((sid) => ({
                                id: sid,
                                name: "",
                                icon_url: "",
                                label: sid,
                              }))
                          ).map((step, idx, arr) => (
                            <span
                              key={`${combo.combo_id}-${idx}-${step.id}`}
                              className="inline-flex items-center gap-1"
                            >
                              <span
                                title={step.name || step.label || step.id}
                                aria-label={step.name || step.label || step.id}
                                className="inline-flex items-center gap-1 rounded-md border border-[#FBBF24]/40 bg-[#0B0F19] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF3C7]"
                              >
                                {step.icon_url && (
                                  <img
                                    src={step.icon_url}
                                    alt={step.name || step.label}
                                    loading="lazy"
                                    decoding="async"
                                    onError={(e) => {
                                      e.currentTarget.style.display = "none";
                                    }}
                                    className="h-5 w-5 rounded-full object-cover"
                                  />
                                )}
                                <span>{step.label || step.name || step.id}</span>
                              </span>
                              {idx < arr.length - 1 && (
                                <span
                                  aria-hidden="true"
                                  className="text-[10px] font-bold text-[#94A3B8]"
                                >
                                  →
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {combo.desc && (
                        <p className="text-xs leading-relaxed text-[#CBD5E1]">
                          {combo.desc}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export function HeroesView({
  bundle,
  context,
  draft,
  dataBasePath,
  appBasePath = "./",
  initialHeroSlug = null,
  initialFocusSection = null,
  initialBuildLane = null,
  onAddToDraft,
  onNavigate,
  onCustomizeBuild,
}: HeroesViewProps) {
  const isDesktopLg = useIsDesktopLg();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<string>("all");
  const [lane, setLane] = useState<LaneSlug | "all">("all");
  const [selectedHeroId, setSelectedHeroId] = useState<number | null>(() => {
    if (!initialHeroSlug) return null;
    const match = Object.values(bundle.heroes).find(
      (h) => heroSlug(h.name) === initialHeroSlug,
    );
    return match ? match.id : null;
  });
  const [details, setDetails] = useState<HeroDetailsBundle | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsRetryTick, setDetailsRetryTick] = useState(0);
  const [builds, setBuilds] = useState<HeroBuildsBundle | null>(null);
  const [buildsLoading, setBuildsLoading] = useState(false);
  const [buildsError, setBuildsError] = useState<string | null>(null);
  const [buildsRetryTick, setBuildsRetryTick] = useState(0);

  const selectedTriggerRef = useRef<HTMLElement | null>(null);
  const heroBtnRefs = useRef<Map<number, HTMLAnchorElement>>(new Map());

  useEffect(() => {
    if (!initialHeroSlug) return;
    const match = Object.values(bundle.heroes).find(
      (h) => heroSlug(h.name) === initialHeroSlug,
    );
    if (match) {
      setSelectedHeroId(match.id);
    }
  }, [initialHeroSlug, bundle.heroes]);

  const sliceKey = `${context.rank}:${context.days}`;
  const tierMap = useMemo(
    () => getTierLookupMap(bundle.tierLists, sliceKey),
    [bundle.tierLists, sliceKey],
  );

  const roleOptions = useMemo(() => {
    const vals = Object.values(bundle.manifest.roles);
    return vals.length > 0
      ? vals
      : ["Tank", "Fighter", "Assassin", "Mage", "Marksman", "Support"];
  }, [bundle.manifest.roles]);

  const sortedHeroes = useMemo(() => {
    const list = Object.values(bundle.heroes);
    return list.sort((a, b) => {
      const scoreA = tierMap.get(a.id)?.meta_score ?? 0;
      const scoreB = tierMap.get(b.id)?.meta_score ?? 0;
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }
      return a.id - b.id;
    });
  }, [bundle.heroes, tierMap]);

  const searchMeta = useMemo(
    () =>
      filterAndRankHeroes(sortedHeroes, (h) => h, search, {
        activeLane: lane,
        roleFilter: role,
        includeSpeciality: true,
        tieBreak: (a, b) => {
          const scoreA = tierMap.get(a.id)?.meta_score ?? 0;
          const scoreB = tierMap.get(b.id)?.meta_score ?? 0;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return a.id - b.id;
        },
      }),
    [sortedHeroes, search, lane, role, tierMap],
  );
  const filteredHeroes = useMemo(
    () => searchMeta.results.map((r) => r.item),
    [searchMeta],
  );

  useEffect(() => {
    if (selectedHeroId === null) {
      return;
    }
    let cancelled = false;
    setDetailsLoading(true);
    setDetailsError(null);
    loadHeroDetails(dataBasePath)
      .then((loaded) => {
        if (!cancelled) {
          setDetails(loaded);
          setDetailsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDetailsError(
            err instanceof Error ? err.message : "Failed to load hero details",
          );
          setDetailsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedHeroId, dataBasePath, detailsRetryTick]);

  useEffect(() => {
    if (selectedHeroId === null) {
      return;
    }
    let cancelled = false;
    setBuildsLoading(true);
    setBuildsError(null);
    loadHeroBuilds(dataBasePath)
      .then((loaded) => {
        if (!cancelled) {
          setBuilds(loaded);
          setBuildsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setBuildsError(
            err instanceof Error ? err.message : "Failed to load hero builds",
          );
          setBuildsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedHeroId, dataBasePath, buildsRetryTick]);

  const restoreFocusToTrigger = useCallback(() => {
    const el = selectedTriggerRef.current;
    if (el && typeof el.focus === "function") {
      el.focus();
    }
  }, []);

  const handleCloseDetail = useCallback(() => {
    setSelectedHeroId(null);
    if (isDesktopLg) {
      window.setTimeout(restoreFocusToTrigger, 0);
    }
  }, [isDesktopLg, restoreFocusToTrigger]);

  useEffect(() => {
    if (!isDesktopLg || selectedHeroId === null) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleCloseDetail();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDesktopLg, selectedHeroId, handleCloseDetail]);

  const handleSelectHeroFromGrid = (heroId: number, el: HTMLElement) => {
    selectedTriggerRef.current = el;
    setSelectedHeroId(heroId);
  };

  const handleSelectTargetHero = (heroId: number) => {
    const gridBtn = heroBtnRefs.current.get(heroId);
    if (gridBtn) {
      selectedTriggerRef.current = gridBtn;
    }
    setSelectedHeroId(heroId);
  };

  const handleResetFilters = () => {
    setSearch("");
    setRole("all");
    setLane("all");
  };

  const selectedHero =
    selectedHeroId !== null ? bundle.heroes[String(selectedHeroId)] : undefined;
  const selectedTierRow =
    selectedHero !== undefined ? tierMap.get(selectedHero.id) : undefined;
  const selectedDetail =
    selectedHero !== undefined ? details?.[String(selectedHero.id)] : undefined;

  return (
    <div className="space-y-3">
      {/* Header & Filter Toolbar */}
      <section
        aria-label="Hero Explorer Controls"
        className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-[#F8FAFC]">
            Hero &amp; Matchup Explorer
          </h1>
          <span
            aria-live="polite"
            className="text-xs font-medium text-[#94A3B8] tabular-nums"
          >
            <strong className="text-[#F8FAFC]">{filteredHeroes.length}</strong> /{" "}
            {Object.keys(bundle.heroes).length} heroes
          </span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_118px] gap-2 sm:grid-cols-[minmax(0,1fr)_180px]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search hero or speciality..."
              aria-label="Search heroes in explorer"
              className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#94A3B8]"
            />
          </div>

          <select
            aria-label="Filter by role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 text-sm font-medium text-[#F8FAFC]"
          >
            <option value="all">All Roles</option>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {/* Horizontal-Scroll Lane Chips */}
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
        <div
          role="group"
          aria-label="Filter by lane"
          className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          <button
            type="button"
            onClick={() => setLane("all")}
            aria-pressed={lane === "all"}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
              lane === "all"
                ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                : "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] hover:text-[#F8FAFC]"
            }`}
          >
            <LaneIcon lane="all" manifest={bundle.manifest} size={14} />
            <span>All</span>
          </button>

          {LANE_ORDER.map((l) => {
            const active = lane === l;
            return (
              <button
                key={l}
                type="button"
                onClick={() => setLane(l)}
                aria-pressed={active}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                    : "border-[#2A3650] bg-[#0B0F19] text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                <LaneIcon lane={l} manifest={bundle.manifest} size={14} />
                <span>{getLaneLabel(l, true)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Grid + Desktop Split Pane */}
      <div
        className={
          isDesktopLg && selectedHero
            ? "lg:grid lg:grid-cols-[minmax(0,1fr)_480px] lg:items-start lg:gap-4"
            : ""
        }
      >
        <section aria-label="133-Hero Grid">
          {filteredHeroes.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-6 text-center">
              <p className="text-sm text-[#94A3B8]">
                No heroes match{" "}
                {search.trim() ? `"${search.trim()}"` : "your selected filters"}.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-4 text-sm font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div
              className={`grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-7 ${
                isDesktopLg && selectedHero
                  ? "lg:grid-cols-5 xl:grid-cols-6"
                  : "lg:grid-cols-8"
              }`}
            >
              {filteredHeroes.map((hero) => {
                const tRow = tierMap.get(hero.id);
                const tier = (tRow?.tier ?? "B") as TierLetter;
                const isSelected = selectedHeroId === hero.id;
                return (
                  <a
                    key={hero.id}
                    ref={(el) => {
                      if (el) {
                        heroBtnRefs.current.set(hero.id, el);
                      } else {
                        heroBtnRefs.current.delete(hero.id);
                      }
                    }}
                    href={`${appBasePath}heroes/${heroSlug(hero.name)}/`}
                    data-hero-id={hero.id}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                        return;
                      }
                      e.preventDefault();
                      handleSelectHeroFromGrid(hero.id, e.currentTarget);
                    }}
                    className={`group relative flex min-h-[44px] w-full flex-col items-center gap-1 rounded-xl border p-1.5 text-center transition-colors ${
                      isSelected
                        ? "border-[#38BDF8] bg-[#1B2438] ring-1 ring-[#38BDF8]"
                        : "border-[#2A3650] bg-[#131A2A] hover:border-[#38BDF8]/70 hover:bg-[#1B2438]"
                    }`}
                  >
                    <div className="relative w-full">
                      <HeroAvatar
                        hero={hero}
                        preferredKind="squarehead"
                        sizeClass="w-full aspect-square"
                        lazy={true}
                      />
                      <span className="absolute right-1 top-1">
                        <TierBadge tier={tier} />
                      </span>
                    </div>
                    <span className="w-full truncate text-xs font-semibold text-[#F8FAFC]">
                      {hero.name}
                    </span>
                  </a>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop >= 1024px Sticky Split Pane */}
        {isDesktopLg && selectedHero && (
          <aside
            aria-label={`${selectedHero.name} detail panel`}
            className="sticky top-[68px] max-h-[calc(100dvh-84px)] overflow-y-auto rounded-xl border border-[#2A3650] bg-[#131A2A] p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#2A3650] pb-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">
                Hero Detail
              </span>
              <button
                type="button"
                onClick={handleCloseDetail}
                aria-label="Close hero details"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#1B2438] text-[#94A3B8] hover:border-[#38BDF8] hover:text-[#F8FAFC]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <HeroDetailContent
              bundle={bundle}
              context={context}
              draft={draft}
              hero={selectedHero}
              tierRow={selectedTierRow}
              detail={selectedDetail}
              detailsLoading={detailsLoading}
              detailsError={detailsError}
              builds={builds}
              buildsLoading={buildsLoading}
              buildsError={buildsError}
              appBasePath={appBasePath}
              focusSection={initialFocusSection}
              preferredBuildLane={initialBuildLane}
              onRetryDetails={() => setDetailsRetryTick((t) => t + 1)}
              onRetryBuilds={() => setBuildsRetryTick((t) => t + 1)}
              onSelectHero={handleSelectTargetHero}
              onAddToDraft={onAddToDraft}
              onNavigate={onNavigate}
              onCustomizeBuild={onCustomizeBuild}
            />
          </aside>
        )}
      </div>

      {/* Mobile / Tablet < 1024px Radix Dialog Sheet */}
      {!isDesktopLg && selectedHero && (
        <Dialog.Root
          open={true}
          onOpenChange={(open) => {
            if (!open) {
              handleCloseDetail();
            }
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px]" />
            <Dialog.Content
              onCloseAutoFocus={(event) => {
                if (
                  selectedTriggerRef.current &&
                  typeof selectedTriggerRef.current.focus === "function"
                ) {
                  event.preventDefault();
                  selectedTriggerRef.current.focus();
                }
              }}
              className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col bg-[#131A2A] text-[#F8FAFC] sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[92dvh] sm:w-[min(680px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:border-[#2A3650] sm:shadow-2xl"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#2A3650] bg-[#1B2438] px-3 py-2 sm:rounded-t-2xl">
                <button
                  type="button"
                  onClick={handleCloseDetail}
                  aria-label="Back to hero grid"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#131A2A] px-3 text-xs font-semibold text-[#F8FAFC] hover:border-[#38BDF8]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back</span>
                </button>

                <div className="min-w-0 flex-1 text-center">
                  <Dialog.Title asChild>
                    <span className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">
                      Hero Detail
                    </span>
                  </Dialog.Title>
                  <Dialog.Description className="sr-only">
                    Meta statistics, kit ratings, matchups, skills, and relations
                    for {selectedHero.name}.
                  </Dialog.Description>
                </div>

                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Close hero details"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#131A2A] text-[#94A3B8] hover:border-[#38BDF8] hover:text-[#F8FAFC]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </Dialog.Close>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4">
                <HeroDetailContent
                  bundle={bundle}
                  context={context}
                  draft={draft}
                  hero={selectedHero}
                  tierRow={selectedTierRow}
                  detail={selectedDetail}
                  detailsLoading={detailsLoading}
                  detailsError={detailsError}
                  builds={builds}
                  buildsLoading={buildsLoading}
                  buildsError={buildsError}
                  appBasePath={appBasePath}
                  focusSection={initialFocusSection}
                  preferredBuildLane={initialBuildLane}
                  onRetryDetails={() => setDetailsRetryTick((t) => t + 1)}
                  onRetryBuilds={() => setBuildsRetryTick((t) => t + 1)}
                  onSelectHero={handleSelectTargetHero}
                  onAddToDraft={onAddToDraft}
                  onNavigate={onNavigate}
                  onCustomizeBuild={onCustomizeBuild}
                />
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </div>
  );
}
