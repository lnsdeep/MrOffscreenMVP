import { AlertTriangle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { BottomNav } from "./components/BottomNav";
import { ContextBar } from "./components/ContextBar";
import { loadBootBundle } from "./data/loader";
import type { BootBundle, ContextState, DraftState } from "./data/types";
import {
  addHeroToDraft,
  createEmptyDraft,
  loadContextState,
  loadDraftState,
  saveContextState,
  saveDraftState,
  type DraftInsertResult,
  type DraftInsertTarget,
} from "./state/persistence";
import { useHashRoute } from "./state/router";
import {
  DraftPlaceholderView,
  HeroesPlaceholderView,
  StatusPlaceholderView,
} from "./views/PlaceholderViews";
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
  const [context, setContext] = useState<ContextState>(() => loadContextState());
  const [draft, setDraft] = useState<DraftState>(() => loadDraftState());

  const fetchBoot = useCallback(() => {
    setLoading(true);
    setError(null);
    loadBootBundle(dataBasePath)
      .then((loaded) => {
        setBundle(loaded);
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

  const handleContextChange = useCallback((next: ContextState) => {
    setContext(next);
    saveContextState(next);
  }, []);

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

  const handleResetDraft = useCallback(() => {
    const empty = createEmptyDraft(draft.banLimit);
    setDraft(empty);
    saveDraftState(empty);
  }, [draft.banLimit]);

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
          <DraftPlaceholderView
            bundle={bundle}
            draft={draft}
            onResetDraft={handleResetDraft}
            onNavigate={navigate}
          />
        )}
        {route === "heroes" && (
          <HeroesPlaceholderView bundle={bundle} onNavigate={navigate} />
        )}
        {route === "status" && (
          <StatusPlaceholderView bundle={bundle} onNavigate={navigate} />
        )}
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
