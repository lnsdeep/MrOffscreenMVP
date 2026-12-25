import { AlertTriangle, ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BottomNav } from "./components/BottomNav";
import { ContextBar } from "./components/ContextBar";
import { GITHUB_REPO_URL, GitHubIcon } from "./components/GitHubIcon";
import {
  loadBootBundle,
  resolveAppBasePath,
  setActiveMountRoot,
} from "./data/loader";
import type { BanLimit, BootBundle, ContextState, DraftState } from "./data/types";
import {
  addHeroToDraft,
  createEmptyDraft,
  getDefaultBanLimitForRank,
  isDraftEmpty,
  loadContextState,
  loadDraftState,
  sanitizeContextState,
  sanitizeDraftState,
  saveContextState,
  saveDraftState,
  setDraftBanLimit,
  type DraftInsertResult,
  type DraftInsertTarget,
} from "./state/persistence";
import { heroSlug, useAppRoute } from "./state/router";
import { ArmoryView } from "./views/ArmoryView";
import { BuildLabView } from "./views/BuildLabView";
import { DraftView } from "./views/DraftView";
import { HeroesView } from "./views/HeroesView";
import { StatusView } from "./views/StatusView";
import { TierListView } from "./views/TierListView";

interface AppProps {
  initialBundle?: BootBundle | null;
  dataBasePath?: string;
}

function BootSkeleton() {
  return (
    <div className="mx-auto max-w-[1200px] space-y-3 p-3 sm:p-4" aria-busy="true">
      <div className="h-[52px] rounded-xl bg-[#1B2438] animate-pulse" />
      <div className="h-28 rounded-xl bg-[#131A2A] animate-pulse" />
      {Array.from({ length: 5 }).map((_, idx) => (
        <div
          key={idx}
          className="h-24 rounded-xl border border-[#2A3650] bg-[#131A2A] animate-pulse"
        />
      ))}
    </div>
  );
}

export function App({
  initialBundle = null,
  dataBasePath,
}: AppProps) {
  const [routeState, navigate, mountRoot] = useAppRoute();
  const hasMetaAppBase =
    typeof document !== "undefined" &&
    Boolean(document.querySelector('meta[name="app-base"]'));
  const appBasePath = hasMetaAppBase ? mountRoot : resolveAppBasePath();
  const effectiveDataBasePath = dataBasePath ?? `${appBasePath}data/web`;
  useEffect(() => {
    setActiveMountRoot(hasMetaAppBase ? mountRoot : null);
  }, [hasMetaAppBase, mountRoot]);
  const [bundle, setBundle] = useState<BootBundle | null>(initialBundle);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initialBundle);
  const route = routeState.route;
  const [context, setContext] = useState<ContextState>(() => {
    const loaded = sanitizeContextState(loadContextState(), initialBundle?.manifest);
    if (routeState.rank) {
      return sanitizeContextState({ ...loaded, rank: routeState.rank }, initialBundle?.manifest);
    }
    return loaded;
  });
  const [draft, setDraft] = useState<DraftState>(() => {
    const loaded = loadDraftState(initialBundle?.heroes);
    if (isDraftEmpty(loaded)) {
      const defaultLimit = getDefaultBanLimitForRank(context.rank);
      if (loaded.banLimit !== defaultLimit) {
        return { ...loaded, banLimit: defaultLimit };
      }
    }
    return loaded;
  });
  const [banLimitOverridden, setBanLimitOverridden] = useState(false);
  const contextRef = useRef(context);
  contextRef.current = context;
  const banLimitOverriddenRef = useRef(banLimitOverridden);
  banLimitOverriddenRef.current = banLimitOverridden;

  const fetchBoot = useCallback(() => {
    setLoading(true);
    setError(null);
    loadBootBundle(effectiveDataBasePath)
      .then((loaded) => {
        setBundle(loaded);
        const nextContext = sanitizeContextState(
          contextRef.current,
          loaded.manifest,
        );
        saveContextState(nextContext);
        setContext(nextContext);
        setDraft((prev) => {
          const sanitized = sanitizeDraftState(prev, loaded.heroes);
          let nextDraft = sanitized;
          if (!banLimitOverriddenRef.current && isDraftEmpty(sanitized)) {
            const targetLimit = getDefaultBanLimitForRank(nextContext.rank);
            if (sanitized.banLimit !== targetLimit) {
              nextDraft = { ...sanitized, banLimit: targetLimit };
            }
          }
          const changed =
            nextDraft.banLimit !== prev.banLimit ||
            nextDraft.bans.length !== prev.bans.length ||
            nextDraft.allyIds.some((id, idx) => id !== prev.allyIds[idx]) ||
            nextDraft.enemyIds.some((id, idx) => id !== prev.enemyIds[idx]);
          if (changed) {
            saveDraftState(nextDraft);
          }
          return nextDraft;
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load data");
        setLoading(false);
      });
  }, [effectiveDataBasePath]);

  useEffect(() => {
    if (!initialBundle) {
      fetchBoot();
    }
  }, [initialBundle, fetchBoot]);

  const handleContextChange = useCallback(
    (next: ContextState) => {
      const sanitized = sanitizeContextState(next, bundle?.manifest);
      if (sanitized.rank !== context.rank && !banLimitOverridden) {
        const autoLimit = getDefaultBanLimitForRank(sanitized.rank);
        if (autoLimit !== draft.banLimit) {
          setDraft((prev) => setDraftBanLimit(prev, autoLimit));
        }
      }
      setContext(sanitized);
      saveContextState(sanitized);
    },
    [bundle?.manifest, context.rank, banLimitOverridden, draft.banLimit],
  );

  const handleAddToDraft = useCallback(
    (
      heroId: number,
      target: DraftInsertTarget,
      preferredLane?: string,
    ): DraftInsertResult => {
      const result = addHeroToDraft(draft, heroId, target, preferredLane);
      if (result.status === "added") {
        setDraft(result.draft);
      }
      return result;
    },
    [draft],
  );

  const handleDraftChange = useCallback((next: DraftState) => {
    setDraft(next);
  }, []);

  const handleBanLimitManualChange = useCallback(
    (limit: BanLimit) => {
      setBanLimitOverridden(true);
      setDraft((prev) => setDraftBanLimit(prev, limit));
    },
    [],
  );

  const handleResetDraft = useCallback(() => {
    setBanLimitOverridden(false);
    const defaultLimit = getDefaultBanLimitForRank(context.rank);
    const empty = createEmptyDraft(defaultLimit);
    setDraft(empty);
    saveDraftState(empty);
  }, [context.rank]);

  const draftCount =
    draft.allyIds.filter((x) => x !== null).length +
    draft.enemyIds.filter((x) => x !== null).length +
    draft.bans.slice(0, draft.banLimit).length;

  useEffect(() => {
    if (routeState.rank && bundle?.manifest) {
      const next = sanitizeContextState(
        { ...contextRef.current, rank: routeState.rank },
        bundle.manifest,
      );
      if (next.rank !== contextRef.current.rank) {
        setContext(next);
        saveContextState(next);
      }
    }
  }, [routeState.rank, bundle?.manifest]);

  if (loading) {
    return <BootSkeleton />;
  }

  if (error || !bundle) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertTriangle className="h-10 w-10 text-[#FB7185]" aria-hidden="true" />
        <h1 className="text-lg font-bold text-[#F8FAFC]">
          Unable to load MLBB DraftIQ data
        </h1>
        <p className="text-sm text-[#94A3B8]">
          {error ?? "Unknown error loading static web bundle."}
        </p>
        <button
          type="button"
          onClick={fetchBoot}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-4 text-sm font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0F19] text-[#F8FAFC]">
      <ContextBar
        manifest={bundle.manifest}
        context={context}
        route={route}
        draftCount={draftCount}
        appBasePath={appBasePath}
        onContextChange={handleContextChange}
        onNavigate={navigate}
      />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-3 pt-3 pb-4 sm:px-4">
        {route === "tier-list" && (
          <TierListView
            bundle={bundle}
            context={context}
            draft={draft}
            initialLane={routeState.lane}
            appBasePath={appBasePath}
            onAddToDraft={handleAddToDraft}
            onNavigate={navigate}
            onOpenHero={(slug) => navigate("heroes", { heroSlug: slug })}
          />
        )}
        {route === "draft" && (
          <DraftView
            bundle={bundle}
            context={context}
            draft={draft}
            dataBasePath={effectiveDataBasePath}
            appBasePath={appBasePath}
            onDraftChange={handleDraftChange}
            onBanLimitManualChange={handleBanLimitManualChange}
            onResetDraft={handleResetDraft}
            onOpenHeroBuilds={(hero, lane) =>
              navigate("heroes", {
                heroSlug: heroSlug(hero.name),
                focusSection: "builds",
                preferredLane: lane,
              })
            }
            onOpenBuildLab={(query) => navigate("build", { search: query })}
            onOpenArmoryItems={() =>
              navigate("armory", { armorySection: "items" })
            }
          />
        )}
        {route === "heroes" && (
          <HeroesView
            bundle={bundle}
            context={context}
            draft={draft}
            dataBasePath={effectiveDataBasePath}
            appBasePath={appBasePath}
            initialHeroSlug={routeState.heroSlug}
            initialFocusSection={routeState.focusSection ?? null}
            initialBuildLane={routeState.preferredLane ?? null}
            onAddToDraft={handleAddToDraft}
            onNavigate={navigate}
            onCustomizeBuild={(query) => navigate("build", { search: query })}
          />
        )}
        {route === "armory" && (
          <ArmoryView
            section={routeState.armorySection ?? "items"}
            dataBasePath={effectiveDataBasePath}
            appBasePath={appBasePath}
            onSelectSection={(armorySection) =>
              navigate("armory", { armorySection })
            }
            onOpenBuildLab={() => navigate("build")}
          />
        )}
        {route === "build" && (
          <BuildLabView
            bundle={bundle}
            rankTier={context.rank}
            dataBasePath={effectiveDataBasePath}
            appBasePath={appBasePath}
            initialSearch={routeState.search ?? ""}
            onOpenArmory={() => navigate("armory", { armorySection: "items" })}
          />
        )}
        {route === "status" && <StatusView bundle={bundle} />}
      </main>

      <section
        aria-label="Methodology and FAQ"
        className="mx-auto w-full max-w-[1200px] px-3 pb-2 sm:px-4"
      >
        <details className="rounded-xl border border-[#2A3650]/70 bg-[#131A2A]/70 px-3 py-2 text-xs text-[#94A3B8]">
          <summary className="min-h-[32px] cursor-pointer font-semibold text-[#CBD5E1] hover:text-[#38BDF8]">
            How MLBB DraftIQ calculates tier scores, counters &amp; draft win odds
          </summary>
          <p className="mt-2 leading-relaxed">
            Meta tiers use Empirical Bayes smoothed win rate (52%), log ban rate
            (30%), and log pick rate (18%) normalized per rank and lane slice.
            Counter and synergy headlines rely on Official GMS match-type lifts
            with positive values favoring the selected hero and draft-valid
            synergies excluding double-Mid, double-Gold, and double-Jungle
            comps.
          </p>
        </details>
      </section>

      <footer
        aria-label="Site footer"
        className="mx-auto w-full max-w-[1200px] px-3 pt-2 pb-[calc(72px+env(safe-area-inset-bottom))] sm:px-4 md:pb-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A3650]/70 pt-3 text-xs text-[#94A3B8]">
          <div className="space-y-1">
            <span className="block">MLBB DraftIQ by MrOffscreenMVP · Free, Ad-Free &amp; Open Source</span>
            <span className="block text-[11px] text-[#94A3B8]">
              Game data © Moonton · Reference fill:{" "}
              <a
                href="https://mobile-legends.fandom.com/wiki/Mobile_Legends:_Bang_Bang_Wiki"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[#38BDF8]"
              >
                MLBB Wiki (Fandom)
              </a>{" "}
              · Full Builds:{" "}
              <a
                href="https://mlbbhub.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[#38BDF8]"
              >
                MLBB Hub
              </a>{" "}
              · Ranked Core:{" "}
              <a
                href="https://mlbbcore.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[#FBBF24]"
              >
                MLBB Core
              </a>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 font-medium text-[#CBD5E1] transition-colors hover:text-[#38BDF8]"
            >
              <GitHubIcon className="h-3.5 w-3.5 shrink-0" />
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
            <a
              href={`${appBasePath}llms.txt`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center rounded-lg px-2.5 font-mono-nums text-[#94A3B8] transition-colors hover:text-[#38BDF8]"
            >
              llms.txt
            </a>
          </div>
        </div>
      </footer>

      <BottomNav
        route={route}
        draftCount={draftCount}
        appBasePath={appBasePath}
        onNavigate={navigate}
      />
    </div>
  );
}

export default App;
