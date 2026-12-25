import * as Popover from "@radix-ui/react-popover";
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flame,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getLaneLabel } from "../data/lanes";
import { getReferenceIconSrc } from "../data/loader";
import type {
  BuildEmblemRef,
  BuildItemRef,
  BuildSpellRef,
  BuildTalentRef,
  FullHeroBuild,
  HeroBuildTuple,
  HeroBuildsBundle,
  LaneSlug,
} from "../data/types";
import { serializeBuildQuery } from "../engine/buildStats";
import { selectBestBuildLane, selectBestBuildTuples } from "./DraftSlotBuildPreview";

interface HeroBuildsSectionProps {
  heroId: number;
  heroName: string;
  preferredLane?: string;
  rankTier: string;
  rankLabel: string;
  appBasePath?: string;
  builds: HeroBuildsBundle | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onCustomizeBuild?: (query: string) => void;
}

export function RefIcon({
  localPath,
  iconUrl,
  alt,
  appBasePath,
  className,
}: {
  localPath?: string;
  iconUrl?: string;
  alt: string;
  appBasePath: string;
  className: string;
}) {
  const primary = getReferenceIconSrc(localPath, iconUrl, appBasePath);
  const [src, setSrc] = useState<string | null>(primary);

  useEffect(() => {
    setSrc(getReferenceIconSrc(localPath, iconUrl, appBasePath));
  }, [localPath, iconUrl, appBasePath]);

  if (!src) {
    return (
      <span
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center rounded-lg border border-[#2A3650] bg-[#131A2A] text-[10px] font-bold text-[#94A3B8] ${className}`}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => {
        const fallback = (iconUrl || "").trim();
        if (fallback && src !== fallback) {
          setSrc(fallback);
        } else {
          setSrc(null);
        }
      }}
      className={`shrink-0 rounded-lg border border-[#2A3650] bg-[#131A2A] object-cover ${className}`}
    />
  );
}

export function TalentIcon({
  iconUrl,
  name,
  tier,
  sizeClass = "h-7 w-7",
}: {
  iconUrl?: string;
  name: string;
  tier: number;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  if (!iconUrl || failed) {
    return (
      <span
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center rounded-full border border-[#2A3650] bg-[#1B2438] font-mono-nums text-[10px] font-bold text-[#FBBF24] ${sizeClass}`}
      >
        T{tier}
      </span>
    );
  }

  return (
    <img
      src={iconUrl}
      alt={name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full border border-[#2A3650] bg-[#0B0F19] object-cover ${sizeClass}`}
    />
  );
}

export function normalizeBlessingLabel(raw: string | undefined | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    const m = trimmed.match(/['"]name['"]\s*:\s*['"]([^'"]+)['"]/);
    return m ? m[1].trim() : "";
  }
  return trimmed;
}

export function getBlessingKind(name: string): "Jungle" | "Roam" {
  return name.toLowerCase().includes("retribution") ? "Jungle" : "Roam";
}

function ItemPopoverButton({
  item,
  appBasePath,
  showName = false,
  isCore = false,
  blessingName = "",
}: {
  item: BuildItemRef;
  appBasePath: string;
  showName?: boolean;
  isCore?: boolean;
  blessingName?: string;
}) {
  const isExclusive = item.status === "hero_exclusive";
  const cleanBlessing = normalizeBlessingLabel(blessingName);
  const blessingKind = cleanBlessing ? getBlessingKind(cleanBlessing) : null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Inspect item ${item.name}`}
          className={`group relative flex min-h-[44px] items-center rounded-lg transition-colors hover:bg-[#1B2438] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
            showName
              ? `w-full gap-2 border px-2 py-1.5 text-left ${
                  isCore
                    ? "border-[#FBBF24]/50 bg-[#78350F]/15"
                    : "border-[#2A3650] bg-[#0B0F19]"
                }`
              : "min-w-[44px] flex-col gap-0.5 p-0.5"
          }`}
        >
          <RefIcon
            localPath={item.icon}
            iconUrl={item.icon_url}
            alt={item.name}
            appBasePath={appBasePath}
            className={showName ? "h-9 w-9" : "h-10 w-10"}
          />
          {showName && (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <span className="truncate text-[11px] font-semibold text-[#F8FAFC]">
                  {item.name}
                </span>
                {isCore && (
                  <span className="shrink-0 rounded bg-[#FBBF24]/20 px-1 py-0.5 text-[8px] font-bold uppercase text-[#FBBF24]">
                    Core
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#94A3B8]">
                {item.gold !== null && (
                  <span className="font-mono-nums font-semibold text-[#FBBF24]">
                    {item.gold.toLocaleString("en-US")}g
                  </span>
                )}
                {item.cat && <span className="truncate">{item.cat}</span>}
                {isExclusive && (
                  <span className="rounded bg-[#78350F] px-1 text-[9px] font-semibold text-[#FEF3C7]">
                    Passive
                  </span>
                )}
              </div>
              {cleanBlessing && blessingKind && (
                <div className="mt-1">
                  <span
                    className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                      blessingKind === "Jungle"
                        ? "border-[#38BDF8]/40 bg-[#0C4A6E]/40 text-[#BAE6FD]"
                        : "border-[#34D399]/40 bg-[#064E3B]/40 text-[#A7F3D0]"
                    }`}
                  >
                    {blessingKind} · {cleanBlessing}
                  </span>
                </div>
              )}
            </div>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-72 space-y-2 rounded-xl border border-[#2A3650] bg-[#1B2438] p-3 text-xs text-[#F8FAFC] shadow-2xl"
        >
          <div className="flex items-start gap-2.5">
            <RefIcon
              localPath={item.icon}
              iconUrl={item.icon_url}
              alt={item.name}
              appBasePath={appBasePath}
              className="h-10 w-10"
            />
            <div className="min-w-0 flex-1">
              <div className="font-bold text-[#F8FAFC]">{item.name}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#94A3B8]">
                {item.cat && <span>{item.cat}</span>}
                {item.gold !== null && (
                  <span className="font-mono-nums font-semibold text-[#FBBF24]">
                    {item.gold.toLocaleString("en-US")}g
                  </span>
                )}
                {isExclusive && (
                  <span className="rounded border border-[#FBBF24]/40 bg-[#78350F]/40 px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF3C7]">
                    Hero-exclusive
                  </span>
                )}
              </div>
            </div>
          </div>
          {cleanBlessing && blessingKind && (
            <div
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                blessingKind === "Jungle"
                  ? "border-[#38BDF8]/40 bg-[#0C4A6E]/30 text-[#BAE6FD]"
                  : "border-[#34D399]/40 bg-[#064E3B]/30 text-[#A7F3D0]"
              }`}
            >
              Recommended {blessingKind} Blessing: {cleanBlessing}
            </div>
          )}
          {item.stats && (
            <p className="whitespace-pre-line font-mono-nums text-[11px] leading-relaxed text-[#38BDF8]">
              {item.stats}
            </p>
          )}
          {item.passive && (
            <p className="whitespace-pre-line text-[11px] leading-relaxed text-[#CBD5E1]">
              {item.passive}
            </p>
          )}
          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function EmblemPopoverButton({
  emblem,
  appBasePath,
}: {
  emblem: BuildEmblemRef;
  appBasePath: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Inspect emblem ${emblem.name}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2 text-xs font-semibold text-[#F8FAFC] hover:border-[#38BDF8]"
        >
          <RefIcon
            localPath={emblem.icon}
            iconUrl={emblem.icon_url}
            alt={emblem.name}
            appBasePath={appBasePath}
            className="h-6 w-6 rounded-full"
          />
          <span className="truncate">{emblem.name}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-64 space-y-1.5 rounded-xl border border-[#2A3650] bg-[#1B2438] p-3 text-xs text-[#F8FAFC] shadow-2xl"
        >
          <div className="font-bold text-[#F8FAFC]">{emblem.name} Emblem (Lv. 60)</div>
          {emblem.attr && (
            <p className="whitespace-pre-line font-mono-nums text-[11px] leading-relaxed text-[#38BDF8]">
              {emblem.attr}
            </p>
          )}
          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SpellPopoverButton({
  spell,
  appBasePath,
}: {
  spell: BuildSpellRef;
  appBasePath: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Inspect spell ${spell.name}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2 text-xs font-semibold text-[#F8FAFC] hover:border-[#38BDF8]"
        >
          <RefIcon
            localPath={spell.icon}
            iconUrl={spell.icon_url}
            alt={spell.name}
            appBasePath={appBasePath}
            className="h-6 w-6 rounded-full"
          />
          <span>{spell.name}</span>
          {spell.cd !== null && (
            <span className="font-mono-nums text-[10px] text-[#94A3B8]">
              {spell.cd}s
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-64 space-y-1.5 rounded-xl border border-[#2A3650] bg-[#1B2438] p-3 text-xs text-[#F8FAFC] shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#F8FAFC]">{spell.name}</span>
            {spell.cd !== null && (
              <span className="font-mono-nums rounded bg-[#2A3650] px-1.5 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                CD {spell.cd}s
              </span>
            )}
          </div>
          {spell.desc && (
            <p className="whitespace-pre-line text-[11px] leading-relaxed text-[#CBD5E1]">
              {spell.desc}
            </p>
          )}
          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function TalentPopoverButton({ talent }: { talent: BuildTalentRef }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Inspect talent ${talent.name}`}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2 text-[11px] font-medium text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F8FAFC]"
        >
          <TalentIcon
            iconUrl={talent.icon_url}
            name={talent.name}
            tier={talent.tier}
            sizeClass="h-5 w-5"
          />
          <span className="max-w-[100px] truncate">{talent.name}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-64 space-y-1.5 rounded-xl border border-[#2A3650] bg-[#1B2438] p-3 text-xs text-[#F8FAFC] shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#F8FAFC]">{talent.name}</span>
            <span className="rounded bg-[#2A3650] px-1.5 py-0.5 text-[10px] font-semibold text-[#CBD5E1]">
              T{talent.tier}
            </span>
          </div>
          {talent.desc && (
            <p className="text-[11px] leading-relaxed text-[#CBD5E1]">{talent.desc}</p>
          )}
          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function HeroBuildsSection({
  heroId,
  heroName,
  preferredLane,
  rankTier,
  appBasePath = "./",
  builds,
  loading,
  error,
  onRetry,
  onCustomizeBuild,
}: HeroBuildsSectionProps) {
  const fullList: FullHeroBuild[] = builds?.full_builds?.heroes?.[String(heroId)] ?? [];
  const hasFull = fullList.length > 0;
  const heroEntry = builds?.heroes?.[String(heroId)];
  const lanes = useMemo(() => (heroEntry ? Object.keys(heroEntry) : []), [heroEntry]);

  const [selectedFullIdx, setSelectedFullIdx] = useState(0);
  const [selectedLane, setSelectedLane] = useState<string>("");
  const [expandedDetails, setExpandedDetails] = useState(false);

  useEffect(() => {
    setSelectedFullIdx(0);
    setExpandedDetails(false);
    setSelectedLane(selectBestBuildLane(heroEntry, preferredLane));
  }, [heroId, preferredLane, heroEntry]);

  const activeFull = hasFull ? fullList[selectedFullIdx] ?? fullList[0] : null;
  const activeLane = lanes.includes(selectedLane) ? selectedLane : lanes[0] ?? "";
  const { tuples: coreTuples, activeRankKey, usedRankFallback } = selectBestBuildTuples(
    heroEntry,
    activeLane,
    rankTier,
  );

  const buildQueryFromFull = (fb: FullHeroBuild, swapOverride?: { itemId: number; replaceId: number | null }) => {
    const items: (number | null)[] = [null, null, null, null, null, null];
    for (let i = 0; i < 6; i += 1) {
      let id = fb.items[i] ?? null;
      if (swapOverride && id !== null && swapOverride.replaceId !== null && id === swapOverride.replaceId) {
        id = swapOverride.itemId;
      }
      items[i] = id;
    }
    const roleLane = (fb.role || "").trim().toLowerCase();
    const mappedLane = ["exp", "mid", "roam", "jungle", "gold"].includes(roleLane)
      ? (roleLane as LaneSlug)
      : ((preferredLane || "gold") as LaneSlug);
    return serializeBuildQuery({
      heroId,
      lane: mappedLane,
      spellId: fb.spell_id,
      emblemId: fb.emblem_id,
      talentIds: [fb.talents[0] ?? null, fb.talents[1] ?? null, fb.talents[2] ?? null],
      itemIds: items,
    });
  };

  const makeCoreQuery = (tuple: HeroBuildTuple) =>
    serializeBuildQuery({
      heroId,
      lane: (activeLane || preferredLane || "gold") as LaneSlug,
      spellId: tuple[2] ?? null,
      emblemId: tuple[3] ?? null,
      talentIds: [tuple[4]?.[0] ?? null, tuple[4]?.[1] ?? null, tuple[4]?.[2] ?? null],
      itemIds: [
        tuple[5]?.[0] ?? null,
        tuple[5]?.[1] ?? null,
        tuple[5]?.[2] ?? null,
        tuple[5]?.[3] ?? null,
        tuple[5]?.[4] ?? null,
        tuple[5]?.[5] ?? null,
      ],
    });

  return (
    <section
      aria-label="Popular Builds and Loadouts"
      className="space-y-3 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#94A3B8]">
          <Shield className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
          <span>Builds &amp; Loadouts</span>
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasFull ? (
            <a
              href={builds?.full_builds?.source_url || "https://mlbbhub.com"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[#38BDF8]/40 bg-[#0C4A6E]/30 px-2 py-0.5 text-[11px] font-semibold leading-none text-[#BAE6FD] hover:border-[#38BDF8]"
            >
              <span>
                MLBB Hub
                {builds?.full_builds?.patch ? ` · Patch ${builds.full_builds.patch}` : ""}
              </span>
              <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <a
              href={builds?.source_url || "https://mlbbcore.com"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[#FBBF24]/40 bg-[#78350F]/30 px-2 py-0.5 text-[11px] font-semibold leading-none text-[#FEF3C7] hover:border-[#FBBF24]"
            >
              <span>MLBB Core (3rd-Party)</span>
              <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            </a>
          )}
          {(builds?.full_builds?.day || builds?.day) && (
            <span className="font-mono-nums text-[10px] text-[#94A3B8]">
              {hasFull ? builds?.full_builds?.day : builds?.day}
            </span>
          )}
        </div>
      </div>

      {loading && (
        <div className="space-y-2" aria-busy="true" aria-label="Loading hero builds">
          <div className="h-16 animate-pulse rounded-lg bg-[#131A2A]" />
          <div className="h-16 animate-pulse rounded-lg bg-[#131A2A]" />
        </div>
      )}

      {!loading && error && (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-[#FB7185]/40 bg-[#131A2A] p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-[#FDA4AF]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Unable to load hero builds</span>
          </div>
          <p className="text-[#94A3B8]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-3 text-xs font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry Builds</span>
          </button>
        </div>
      )}

      {!loading && !error && !hasFull && coreTuples.length === 0 && (
        <p className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-3 text-xs text-[#94A3B8]">
          No measured build snapshot published yet for {heroName}.
        </p>
      )}

      {/* PRIMARY: MLBB Hub Full 6-Item Builds + Situational Flex Swaps */}
      {!loading && !error && hasFull && activeFull && builds && (() => {
        const items = activeFull.items
          .map((eid) => builds.items[String(eid)])
          .filter((it): it is BuildItemRef => Boolean(it));
        const coreSet = new Set(activeFull.core);
        const totalGold = items.reduce((sum, it) => sum + (it.gold ?? 0), 0);
        const spell = activeFull.spell_id !== null ? builds.spells[String(activeFull.spell_id)] : undefined;
        const emblem = activeFull.emblem_id !== null ? builds.emblems[String(activeFull.emblem_id)] : undefined;
        const talents = activeFull.talents
          .map((tid) => builds.talents[tid])
          .filter((t): t is BuildTalentRef => Boolean(t));
        const bootIndex = items.findIndex((it) => it.cat === "Movement");
        const bootBlessing = normalizeBlessingLabel(activeFull.blessing);
        const fullQuery = buildQueryFromFull(activeFull);

        return (
          <div className="space-y-3">
            {/* Build Switcher */}
            {fullList.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Full build preset">
                {fullList.map((fb, idx) => {
                  const active = idx === selectedFullIdx;
                  return (
                    <button
                      key={`${fb.slot}-${fb.name}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedFullIdx(idx);
                        setExpandedDetails(false);
                      }}
                      className={`min-h-[44px] rounded-lg border px-2.5 text-left text-[11px] font-semibold transition-colors ${
                        active
                          ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                          : "border-[#2A3650] bg-[#131A2A] text-[#CBD5E1] hover:border-[#38BDF8]/60"
                      }`}
                    >
                      <span>{fb.name || `Build #${idx + 1}`}</span>
                      {fb.role && (
                        <span className="ml-1.5 text-[10px] opacity-75">({fb.role})</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Recommended Battle Spell */}
            {spell && (
              <div className="space-y-1.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5">
                <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#38BDF8]">
                  <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Recommended Battle Spell</span>
                </h4>
                <div className="flex items-start gap-2.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2">
                  <RefIcon
                    localPath={spell.icon}
                    iconUrl={spell.icon_url}
                    alt={spell.name}
                    appBasePath={appBasePath}
                    className="h-9 w-9 rounded-full"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[#F8FAFC]">{spell.name}</span>
                      {spell.cd !== null && (
                        <span className="font-mono-nums rounded bg-[#1B2438] px-1.5 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                          CD {spell.cd}s
                        </span>
                      )}
                    </div>
                    {spell.desc && (
                      <p className="text-[11px] leading-snug text-[#94A3B8] line-clamp-2">
                        {spell.desc}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Recommended Emblem & Talents */}
            {emblem && (
              <div className="space-y-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5">
                <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#FBBF24]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Recommended Emblem &amp; Talent Setup</span>
                </h4>
                <div className="space-y-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2.5">
                  <div className="flex items-center gap-2">
                    <RefIcon
                      localPath={emblem.icon}
                      iconUrl={emblem.icon_url}
                      alt={emblem.name}
                      appBasePath={appBasePath}
                      className="h-8 w-8 rounded-full"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#F8FAFC]">
                        {emblem.name} Emblem (Lv. 60)
                      </div>
                      {emblem.attr && (
                        <div className="font-mono-nums text-[10px] text-[#38BDF8]">
                          {emblem.attr.split(/\r?\n/).join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>

                  {talents.length > 0 && (
                    <div className="grid grid-cols-1 gap-1 pt-0.5">
                      {talents.map((talent) => (
                        <div
                          key={talent.id}
                          className="flex items-start gap-2 rounded-md border border-[#2A3650]/70 bg-[#131A2A] px-2 py-1.5"
                        >
                          <TalentIcon
                            iconUrl={talent.icon_url}
                            name={talent.name}
                            tier={talent.tier}
                            sizeClass="h-7 w-7"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-[#F8FAFC]">
                                {talent.name}
                              </span>
                              <span className="rounded bg-[#1B2438] px-1 py-0.5 font-mono-nums text-[9px] font-semibold text-[#FBBF24]">
                                T{talent.tier}
                              </span>
                            </div>
                            {talent.desc && (
                              <p className="text-[10px] leading-snug text-[#94A3B8]">
                                {talent.desc}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Full 6-Item Equipment Card */}
            <article className="space-y-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#F8FAFC]">
                  {activeFull.name}{" "}
                  <span className="font-normal text-[#94A3B8]">
                    ({items.length} items)
                  </span>
                </span>
                {totalGold > 0 && (
                  <span className="font-mono-nums font-bold text-[#FBBF24]">
                    {totalGold.toLocaleString("en-US")}g
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {items.map((item, idx) => (
                  <ItemPopoverButton
                    key={`${activeFull.slot}-${idx}-${item.id}`}
                    item={item}
                    appBasePath={appBasePath}
                    showName
                    isCore={coreSet.has(item.id)}
                    blessingName={idx === bootIndex ? bootBlessing : ""}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  aria-expanded={expandedDetails}
                  onClick={() => setExpandedDetails((v) => !v)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-2.5 text-[11px] font-semibold text-[#CBD5E1] hover:border-[#38BDF8] hover:text-[#F8FAFC]"
                >
                  {expandedDetails ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{expandedDetails ? "Hide Item Details" : "Show Item Details"}</span>
                </button>

                <a
                  href={`${appBasePath}build/${fullQuery}`}
                  onClick={(e) => {
                    if (!onCustomizeBuild) return;
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onCustomizeBuild(fullQuery);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 text-[11px] font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Customize in Build Lab</span>
                </a>
              </div>

              {expandedDetails && (
                <div className="space-y-1.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2.5">
                  {items.map((item, idx) => (
                    <div
                      key={`det-${idx}-${item.id}`}
                      className="space-y-0.5 border-b border-[#2A3650]/60 pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-[#F8FAFC]">{item.name}</span>
                        {item.gold !== null && (
                          <span className="font-mono-nums text-[#FBBF24]">
                            {item.gold.toLocaleString("en-US")}g
                          </span>
                        )}
                      </div>
                      {idx === bootIndex && bootBlessing && (
                        <p className="text-[10px] font-semibold text-[#A7F3D0]">
                          Recommended {getBlessingKind(bootBlessing)} Blessing: {bootBlessing}
                        </p>
                      )}
                      {item.stats && (
                        <p className="font-mono-nums text-[10px] leading-snug text-[#38BDF8]">
                          {item.stats.split(/\r?\n/).join(" · ")}
                        </p>
                      )}
                      {item.passive && (
                        <p className="text-[10px] leading-snug text-[#94A3B8]">
                          {item.passive.replace(/\r?\n/g, " ")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </article>

            {/* Optional Swappable Situational Slots (flexItems) */}
            {activeFull.flex.length > 0 && (
              <div className="space-y-2 rounded-xl border border-dashed border-[#FBBF24]/50 bg-[#78350F]/10 p-2.5">
                <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#FBBF24]">
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Optional Situational Swaps ({activeFull.flex.length})</span>
                </h4>
                <div className="space-y-2">
                  {activeFull.flex.map((fx, idx) => {
                    if (fx.kind === "blessing" && fx.name) {
                      const bKind = getBlessingKind(fx.name);
                      return (
                        <div
                          key={`fx-bl-${idx}-${fx.name}`}
                          className="flex items-start gap-2.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2"
                        >
                          <span
                            aria-hidden="true"
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-[10px] font-bold ${
                              bKind === "Jungle"
                                ? "border-[#38BDF8]/40 bg-[#0C4A6E]/30 text-[#BAE6FD]"
                                : "border-[#34D399]/40 bg-[#064E3B]/30 text-[#A7F3D0]"
                            }`}
                          >
                            <Sparkles className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-[#F8FAFC]">
                                  {fx.name}
                                </span>
                                <span className="rounded bg-[#1B2438] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#CBD5E1]">
                                  {bKind} Blessing
                                </span>
                              </div>
                              {fx.replace_name && (
                                <span className="rounded bg-[#1B2438] px-1.5 py-0.5 text-[10px] text-[#CBD5E1]">
                                  Replaces {fx.replace_name}
                                </span>
                              )}
                            </div>
                            {fx.trigger && (
                              <p className="text-[11px] leading-snug text-[#94A3B8]">
                                {fx.trigger}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    }
                    const swapItem =
                      fx.item_id !== undefined ? builds.items[String(fx.item_id)] : undefined;
                    const repItem =
                      fx.replace_id !== null && fx.replace_id !== undefined
                        ? builds.items[String(fx.replace_id)]
                        : undefined;
                    if (!swapItem || fx.item_id === undefined) return null;
                    const swapQuery = buildQueryFromFull(activeFull, {
                      itemId: fx.item_id,
                      replaceId: fx.replace_id ?? null,
                    });
                    return (
                      <div
                        key={`fx-${idx}-${fx.item_id}`}
                        className="flex items-start gap-2.5 rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2"
                      >
                        <RefIcon
                          localPath={swapItem.icon}
                          iconUrl={swapItem.icon_url}
                          alt={swapItem.name}
                          appBasePath={appBasePath}
                          className="h-9 w-9"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-[#F8FAFC]">
                                {swapItem.name}
                              </span>
                              {swapItem.gold !== null && (
                                <span className="font-mono-nums text-[10px] font-semibold text-[#FBBF24]">
                                  {swapItem.gold.toLocaleString("en-US")}g
                                </span>
                              )}
                            </div>
                            {repItem && (
                              <span className="rounded bg-[#1B2438] px-1.5 py-0.5 text-[10px] text-[#CBD5E1]">
                                Replaces {repItem.name}
                              </span>
                            )}
                          </div>
                          {fx.trigger && (
                            <p className="text-[11px] leading-snug text-[#94A3B8]">
                              {fx.trigger}
                            </p>
                          )}
                          <a
                            href={`${appBasePath}build/${swapQuery}`}
                            onClick={(e) => {
                              if (!onCustomizeBuild) return;
                              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                                return;
                              }
                              e.preventDefault();
                              onCustomizeBuild(swapQuery);
                            }}
                            className="inline-flex min-h-[32px] items-center gap-1 text-[10px] font-semibold text-[#38BDF8] hover:underline"
                          >
                            <span>Test swap in Build Lab →</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* SECONDARY (or Fallback): MLBB Core Ranked WR%/Pick% 3-Item Core */}
      {!loading && !error && coreTuples.length > 0 && builds && (
        <details open={!hasFull} className="rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5">
          <summary className="flex min-h-[32px] cursor-pointer flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-[#CBD5E1] hover:text-[#38BDF8]">
            <span>
              {hasFull
                ? "Ranked Core Stats (MLBB Core · WR% / Pick%)"
                : "Core Builds (3–4 items · MLBB Core)"}
            </span>
            {usedRankFallback && (
              <span className="font-normal normal-case text-[#94A3B8]">
                {activeRankKey === "all" ? "All Ranks" : activeRankKey}
              </span>
            )}
          </summary>

          <div className="mt-2.5 space-y-2.5">
            {lanes.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Build lane">
                {lanes.map((laneKey) => {
                  const isActive = laneKey === activeLane;
                  return (
                    <button
                      key={laneKey}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setSelectedLane(laneKey)}
                      className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                        isActive
                          ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]"
                          : "border-[#2A3650] bg-[#0B0F19] text-[#CBD5E1]"
                      }`}
                    >
                      {getLaneLabel(laneKey)}
                    </button>
                  );
                })}
              </div>
            )}

            {coreTuples.map((tuple, idx) => {
              const [pickRate, winRate, spellId, emblemId, talentIds, itemIds] = tuple;
              const spell = spellId !== null ? builds.spells[String(spellId)] : undefined;
              const emblem = emblemId !== null ? builds.emblems[String(emblemId)] : undefined;
              const talents = talentIds
                .map((tid) => builds.talents[tid])
                .filter((t): t is BuildTalentRef => Boolean(t));
              const items = itemIds
                .map((eid) => builds.items[String(eid)])
                .filter((it): it is BuildItemRef => Boolean(it));
              const totalGold = items.reduce((sum, it) => sum + (it.gold ?? 0), 0);

              return (
                <article
                  key={`core-${activeLane}-${activeRankKey}-${idx}`}
                  className="space-y-2 rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#F8FAFC]">
                      Core Build #{idx + 1}{" "}
                      <span className="font-normal text-[#94A3B8]">
                        ({items.length} core items)
                      </span>
                    </span>
                    <div className="flex items-center gap-2 font-mono-nums text-[11px]">
                      <span className="text-[#34D399]">
                        WR {(winRate * 100).toFixed(1)}%
                      </span>
                      <span className="text-[#CBD5E1]">
                        Pick {(pickRate * 100).toFixed(1)}%
                      </span>
                      {totalGold > 0 && (
                        <span className="text-[#FBBF24]">
                          {totalGold.toLocaleString("en-US")}g
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {items.map((item) => (
                      <ItemPopoverButton
                        key={`c-${idx}-${item.id}`}
                        item={item}
                        appBasePath={appBasePath}
                      />
                    ))}
                    {emblem && (
                      <EmblemPopoverButton emblem={emblem} appBasePath={appBasePath} />
                    )}
                    {spell && (
                      <SpellPopoverButton spell={spell} appBasePath={appBasePath} />
                    )}
                    {talents.map((talent) => (
                      <TalentPopoverButton key={`c-${idx}-${talent.id}`} talent={talent} />
                    ))}
                  </div>
                  {!hasFull && (
                    <a
                      href={`${appBasePath}build/${makeCoreQuery(tuple)}`}
                      onClick={(e) => {
                        if (!onCustomizeBuild) return;
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        onCustomizeBuild(makeCoreQuery(tuple));
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1 text-[11px] font-semibold text-[#38BDF8] hover:underline"
                    >
                      <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                      <span>Customize in Build Lab →</span>
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        </details>
      )}

      <p className="text-[11px] leading-relaxed text-[#94A3B8]">
        Full 6-item builds &amp; situational swaps from{" "}
        <a
          href="https://mlbbhub.com"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-[#38BDF8]"
        >
          mlbbhub.com
        </a>
        ; ranked WR%/Pick% cores from{" "}
        <a
          href={builds?.source_url || "https://mlbbcore.com"}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-[#FBBF24]"
        >
          mlbbcore.com
        </a>
        ; item stats, gold, emblem bonuses &amp; spell cooldowns © Moonton + MLBB Wiki (Fandom).
      </p>
    </section>
  );
}
