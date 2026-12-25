import { ExternalLink, RefreshCw, Shield, SlidersHorizontal, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { getLaneLabel } from "../data/lanes";
import { getReferenceIconSrc, loadHeroBuilds } from "../data/loader";
import type {
  BuildItemRef,
  BuildTalentRef,
  HeroBuildTuple,
  HeroBuildsBundle,
  HeroRecord,
  LaneSlug,
} from "../data/types";
import { serializeBuildQuery } from "../engine/buildStats";
import { heroSlug } from "../state/router";

export function selectBestBuildLane(
  heroEntry: Record<string, Record<string, HeroBuildTuple[]>> | undefined,
  preferredLane?: string | null,
): string {
  if (!heroEntry) return "";
  const lanes = Object.keys(heroEntry);
  if (lanes.length === 0) return "";
  if (preferredLane && lanes.includes(preferredLane)) return preferredLane;
  return lanes[0];
}

export function selectBestBuildTuples(
  heroEntry: Record<string, Record<string, HeroBuildTuple[]>> | undefined,
  lane: string,
  rankTier: string,
): { tuples: HeroBuildTuple[]; activeRankKey: string; usedRankFallback: boolean } {
  const rankMap = lane ? heroEntry?.[lane] : undefined;
  const activeRankKey = rankMap?.[rankTier]?.length
    ? rankTier
    : rankMap?.all?.length
      ? "all"
      : rankMap
        ? Object.keys(rankMap)[0] ?? ""
        : "";
  const tuples = activeRankKey ? (rankMap?.[activeRankKey] ?? []).slice(0, 3) : [];
  return {
    tuples,
    activeRankKey,
    usedRankFallback: Boolean(activeRankKey && activeRankKey !== rankTier),
  };
}

function MiniRefIcon({
  localPath,
  iconUrl,
  alt,
  appBasePath,
  sizeClass = "h-7 w-7",
}: {
  localPath?: string;
  iconUrl?: string;
  alt: string;
  appBasePath: string;
  sizeClass?: string;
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
        className={`flex shrink-0 items-center justify-center rounded border border-[#2A3650] bg-[#131A2A] text-[9px] font-bold text-[#94A3B8] ${sizeClass}`}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      title={alt}
      loading="lazy"
      decoding="async"
      onError={() => {
        const fallback = (iconUrl || "").trim();
        if (fallback && src !== fallback) setSrc(fallback);
        else setSrc(null);
      }}
      className={`shrink-0 rounded border border-[#2A3650] bg-[#131A2A] object-cover ${sizeClass}`}
    />
  );
}

interface DraftSlotBuildPreviewProps {
  hero: HeroRecord;
  effectiveLane: LaneSlug;
  rankTier: string;
  dataBasePath: string;
  appBasePath: string;
  onViewFullBuilds: (hero: HeroRecord, lane: LaneSlug) => void;
  onCustomizeBuild: (query: string) => void;
}

export function DraftSlotBuildPreview({
  hero,
  effectiveLane,
  rankTier,
  dataBasePath,
  appBasePath,
  onViewFullBuilds,
  onCustomizeBuild,
}: DraftSlotBuildPreviewProps) {
  const [builds, setBuilds] = useState<HeroBuildsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadHeroBuilds(dataBasePath)
      .then((loaded) => {
        if (!cancelled) {
          setBuilds(loaded);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load builds");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dataBasePath, retryTick]);

  const heroEntry = builds?.heroes?.[String(hero.id)];
  const bestLane = selectBestBuildLane(heroEntry, effectiveLane);
  const { tuples } = selectBestBuildTuples(heroEntry, bestLane, rankTier);
  const topTuple = tuples[0];

  const spell =
    builds && topTuple && topTuple[2] !== null ? builds.spells[String(topTuple[2])] : undefined;
  const emblem =
    builds && topTuple && topTuple[3] !== null ? builds.emblems[String(topTuple[3])] : undefined;
  const talents =
    builds && topTuple
      ? topTuple[4].map((tid) => builds.talents[tid]).filter((t): t is BuildTalentRef => Boolean(t))
      : [];
  const items =
    builds && topTuple
      ? topTuple[5].map((eid) => builds.items[String(eid)]).filter((it): it is BuildItemRef => Boolean(it))
      : [];
  const totalGold = items.reduce((sum, it) => sum + (it.gold ?? 0), 0);

  const fullHref = `${appBasePath}heroes/${heroSlug(hero.name)}/`;
  const buildQuery = serializeBuildQuery({
    heroId: hero.id,
    lane: (bestLane || effectiveLane) as LaneSlug,
    spellId: topTuple?.[2] ?? null,
    emblemId: topTuple?.[3] ?? null,
    talentIds: [
      topTuple?.[4]?.[0] ?? null,
      topTuple?.[4]?.[1] ?? null,
      topTuple?.[4]?.[2] ?? null,
    ],
    itemIds: [
      topTuple?.[5]?.[0] ?? null,
      topTuple?.[5]?.[1] ?? null,
      topTuple?.[5]?.[2] ?? null,
      topTuple?.[5]?.[3] ?? null,
      topTuple?.[5]?.[4] ?? null,
      topTuple?.[5]?.[5] ?? null,
    ],
  });
  const buildHref = `${appBasePath}build/${buildQuery}`;

  return (
    <div className="mt-2 space-y-2 border-t border-[#2A3650] pt-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#FBBF24]">
          <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Top Core ({items.length})</span>
        </span>
        <span className="text-[10px] text-[#94A3B8]">
          {bestLane ? getLaneLabel(bestLane, true) : getLaneLabel(effectiveLane, true)} · MLBB Core
        </span>
      </div>

      {loading && (
        <div className="h-14 animate-pulse rounded-lg bg-[#131A2A]" aria-busy="true" />
      )}

      {!loading && error && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#FB7185]/40 bg-[#131A2A] p-2 text-[11px] text-[#FDA4AF]">
          <span className="truncate">Build load failed</span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded border border-[#38BDF8] px-2 text-[11px] font-semibold text-[#38BDF8]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && !topTuple && (
        <p className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2 text-[11px] text-[#94A3B8]">
          No published build snapshot yet for {hero.name}.
        </p>
      )}

      {!loading && !error && topTuple && builds && (
        <div className="space-y-1.5 rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
          <div className="flex flex-wrap items-center justify-between gap-1 font-mono-nums text-[10px]">
            <span className="font-semibold text-[#34D399]">
              WR {(topTuple[1] * 100).toFixed(1)}%
            </span>
            <span className="text-[#CBD5E1]">
              Pick {(topTuple[0] * 100).toFixed(1)}%
            </span>
            {totalGold > 0 && (
              <span className="text-[#FBBF24]">{totalGold.toLocaleString("en-US")}g</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {items.map((item) => (
              <MiniRefIcon
                key={item.id}
                localPath={item.icon}
                iconUrl={item.icon_url}
                alt={item.name}
                appBasePath={appBasePath}
                sizeClass="h-7 w-7"
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
            {spell && (
              <span className="inline-flex items-center gap-1 rounded border border-[#2A3650] bg-[#0B0F19] px-1.5 py-0.5 text-[#F8FAFC]">
                <MiniRefIcon
                  localPath={spell.icon}
                  iconUrl={spell.icon_url}
                  alt={spell.name}
                  appBasePath={appBasePath}
                  sizeClass="h-4 w-4 rounded-full"
                />
                <span>{spell.name}</span>
                {spell.cd !== null && <span className="text-[#94A3B8]">{spell.cd}s</span>}
              </span>
            )}
            {emblem && (
              <span className="inline-flex items-center gap-1 rounded border border-[#2A3650] bg-[#0B0F19] px-1.5 py-0.5 text-[#F8FAFC]">
                <MiniRefIcon
                  localPath={emblem.icon}
                  iconUrl={emblem.icon_url}
                  alt={emblem.name}
                  appBasePath={appBasePath}
                  sizeClass="h-4 w-4 rounded-full"
                />
                <span>{emblem.name}</span>
              </span>
            )}
          </div>

          {talents.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {talents.map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-0.5 rounded bg-[#0B0F19] px-1.5 py-0.5 text-[10px] text-[#CBD5E1]"
                >
                  <Sparkles className="h-2.5 w-2.5 text-[#FBBF24]" aria-hidden="true" />
                  <span>{t.name}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5">
        <a
          href={fullHref}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onViewFullBuilds(hero, (bestLane || effectiveLane) as LaneSlug);
          }}
          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[#FBBF24]/50 bg-[#78350F]/30 px-2 text-[11px] font-semibold text-[#FEF3C7] hover:border-[#FBBF24]"
        >
          <span>Full Builds</span>
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
        <a
          href={buildHref}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onCustomizeBuild(buildQuery);
          }}
          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2 text-[11px] font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
        >
          <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Customize</span>
        </a>
      </div>
    </div>
  );
}
