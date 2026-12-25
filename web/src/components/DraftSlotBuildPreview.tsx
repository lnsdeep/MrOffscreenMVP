import { ExternalLink, RefreshCw, Shield, SlidersHorizontal, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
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

  const fullList = builds?.full_builds?.heroes?.[String(hero.id)] ?? [];
  const fullTop = fullList[0];
  const heroEntry = builds?.heroes?.[String(hero.id)];
  const bestLane = selectBestBuildLane(heroEntry, effectiveLane);
  const { tuples } = selectBestBuildTuples(heroEntry, bestLane, rankTier);
  const topTuple = tuples[0];

  const activeSpellId = fullTop?.spell_id ?? topTuple?.[2] ?? null;
  const activeEmblemId = fullTop?.emblem_id ?? topTuple?.[3] ?? null;
  const activeTalentIds = fullTop?.talents ?? topTuple?.[4] ?? [];
  const activeItemIds = fullTop?.items ?? topTuple?.[5] ?? [];

  const spell =
    builds && activeSpellId !== null ? builds.spells[String(activeSpellId)] : undefined;
  const emblem =
    builds && activeEmblemId !== null ? builds.emblems[String(activeEmblemId)] : undefined;
  const talents =
    builds
      ? activeTalentIds
          .map((tid) => builds.talents[tid])
          .filter((t): t is BuildTalentRef => Boolean(t))
      : [];
  const items =
    builds
      ? activeItemIds
          .map((eid) => builds.items[String(eid)])
          .filter((it): it is BuildItemRef => Boolean(it))
      : [];
  const totalGold = items.reduce((sum, it) => sum + (it.gold ?? 0), 0);

  const fullHref = `${appBasePath}heroes/${heroSlug(hero.name)}/`;
  const buildQuery = serializeBuildQuery({
    heroId: hero.id,
    lane: (bestLane || effectiveLane) as LaneSlug,
    spellId: activeSpellId,
    emblemId: activeEmblemId,
    talentIds: [
      activeTalentIds[0] ?? null,
      activeTalentIds[1] ?? null,
      activeTalentIds[2] ?? null,
    ],
    itemIds: [
      activeItemIds[0] ?? null,
      activeItemIds[1] ?? null,
      activeItemIds[2] ?? null,
      activeItemIds[3] ?? null,
      activeItemIds[4] ?? null,
      activeItemIds[5] ?? null,
    ],
  });
  const buildHref = `${appBasePath}build/${buildQuery}`;

  return (
    <div className="mt-2 space-y-2 border-t border-[#2A3650] pt-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#FBBF24]">
          <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{fullTop ? `Full Build (${items.length})` : `Top Core (${items.length})`}</span>
        </span>
        <span className="text-[10px] text-[#94A3B8]">
          {fullTop ? "MLBB Hub" : "MLBB Core"}
          {fullTop && fullTop.flex.length > 0 ? ` · +${fullTop.flex.length} swaps` : ""}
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

      {!loading && !error && !fullTop && !topTuple && (
        <p className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2 text-[11px] text-[#94A3B8]">
          No published build snapshot yet for {hero.name}.
        </p>
      )}

      {!loading && !error && (fullTop || topTuple) && builds && (
        <div className="space-y-1.5 rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
          <div className="flex flex-wrap items-center justify-between gap-1 font-mono-nums text-[10px]">
            {fullTop ? (
              <span className="truncate font-semibold text-[#BAE6FD]">{fullTop.name}</span>
            ) : topTuple ? (
              <>
                <span className="font-semibold text-[#34D399]">
                  WR {(topTuple[1] * 100).toFixed(1)}%
                </span>
                <span className="text-[#CBD5E1]">
                  Pick {(topTuple[0] * 100).toFixed(1)}%
                </span>
              </>
            ) : null}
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

          {fullTop?.blessing && !fullTop.blessing.trim().startsWith("{") && (
            <div className="pt-0.5">
              <span
                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                  fullTop.blessing.toLowerCase().includes("retribution")
                    ? "border-[#38BDF8]/40 bg-[#0C4A6E]/30 text-[#BAE6FD]"
                    : "border-[#34D399]/40 bg-[#064E3B]/30 text-[#A7F3D0]"
                }`}
              >
                {fullTop.blessing.toLowerCase().includes("retribution") ? "Jungle" : "Roam"} boot
                blessing: {fullTop.blessing}
              </span>
            </div>
          )}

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
