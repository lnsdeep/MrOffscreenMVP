import { AlertTriangle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BottomNav } from "./components/BottomNav";
import { ContextBar } from "./components/ContextBar";
import { loadBootBundle } from "./data/loader";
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
import { useHashRoute } from "./state/router";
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
  dataBasePath = "./data/web",
}: AppProps) {
  const [bundle, setBundle] = useState<BootBundle | null>(initialBundle);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initialBundle);
  const [route, navigate] = useHashRoute();
  const [context, setContext] = useState<ContextState>(() =>
    sanitizeContextState(loadContextState(), initialBundle?.manifest),
  );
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
    loadBootBundle(dataBasePath)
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
  }, [dataBasePath]);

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

  if (loading) {
    return <BootSkeleton />;
  }

  if (error || !bundle) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertTriangle className="h-10 w-10 text-[#FB7185]" aria-hidden="true" />
        <h1 className="text-lg font-bold text-[#F8FAFC]">
          Unable to load DraftLab data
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
    <div className="min-h-screen bg-[#0B0F19] text-[#F8FAFC]">
      <ContextBar
        manifest={bundle.manifest}
        context={context}
        route={route}
        draftCount={draftCount}
        onContextChange={handleContextChange}
        onNavigate={navigate}
      />

      <main className="mx-auto max-w-[1200px] px-3 pt-3 pb-[calc(72px+env(safe-area-inset-bottom))] sm:px-4 md:pb-8">
        {route === "tier-list" && (
          <TierListView
            bundle={bundle}
            context={context}
            draft={draft}
            onAddToDraft={handleAddToDraft}
            onNavigate={navigate}
          />
        )}
        {route === "draft" && (
          <DraftView
            bundle={bundle}
            context={context}
            draft={draft}
            onDraftChange={handleDraftChange}
            onBanLimitManualChange={handleBanLimitManualChange}
            onResetDraft={handleResetDraft}
          />
        )}
        {route === "heroes" && (
          <HeroesView
            bundle={bundle}
            context={context}
            draft={draft}
            dataBasePath={dataBasePath}
            onAddToDraft={handleAddToDraft}
            onNavigate={navigate}
          />
        )}
        {route === "status" && <StatusView bundle={bundle} />}
      </main>

      <BottomNav
        route={route}
        draftCount={draftCount}
        onNavigate={navigate}
      />
    </div>
  );
}

export default App;
