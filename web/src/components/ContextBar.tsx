import { useEffect, useState } from "react";
import { BarChart3, Package, Shield, SlidersHorizontal, Swords, Users } from "lucide-react";
import { resolveAppBasePath } from "../data/loader";
import type { AppRoute, ContextState, ManifestData } from "../data/types";
import { routeToRelativePath } from "../state/router";
import { GITHUB_REPO_URL, GitHubIcon } from "./GitHubIcon";

interface ContextBarProps {
  manifest: ManifestData;
  context: ContextState;
  route: AppRoute;
  draftCount: number;
  appBasePath?: string;
  onContextChange: (next: ContextState) => void;
  onNavigate: (route: AppRoute) => void;
}

const RANK_ORDER = ["glory", "honor", "mythic", "legend", "epic", "all"];

const SHORT_RANK_LABELS: Record<string, string> = {
  glory: "Glory+",
  honor: "Honor",
  mythic: "Mythic",
  legend: "Legend",
  epic: "Epic",
  all: "ALL",
};

const NAV_ITEMS: ReadonlyArray<{
  id: AppRoute;
  label: string;
  Icon: typeof BarChart3;
}> = [
  { id: "tier-list", label: "Meta", Icon: BarChart3 },
  { id: "draft", label: "Draft", Icon: Swords },
  { id: "heroes", label: "Heroes", Icon: Users },
  { id: "build", label: "Build", Icon: SlidersHorizontal },
  { id: "armory", label: "Armory", Icon: Package },
  { id: "status", label: "Trust", Icon: Shield },
];

function useIsNarrow(maxWidthPx = 479): boolean {
  const [narrow, setNarrow] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(`(max-width: ${maxWidthPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia(`(max-width: ${maxWidthPx}px)`);
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [maxWidthPx]);

  return narrow;
}

export function getFreshnessSummary(lastUpdatedUtc: string): {
  shortText: string;
  dotClass: string;
  ageDays: number;
  label: string;
} {
  const parsedMs = Date.parse(lastUpdatedUtc);
  if (Number.isNaN(parsedMs)) {
    return {
      shortText: "N/A",
      dotClass: "bg-[#94A3B8]",
      ageDays: 0,
      label: "Data freshness unknown",
    };
  }
  const diffMs = Math.max(0, Date.now() - parsedMs);
  const ageHours = Math.floor(diffMs / (1000 * 60 * 60));
  const ageDays = diffMs / (1000 * 60 * 60 * 24);
  const shortText = ageHours < 24 ? `${Math.max(1, ageHours)}h` : `${Math.floor(ageDays)}d`;

  let dotClass = "bg-[#34D399]";
  if (ageDays > 14) {
    dotClass = "bg-[#FB7185]";
  } else if (ageDays >= 8) {
    dotClass = "bg-[#FBBF24]";
  }

  return {
    shortText,
    dotClass,
    ageDays,
    label: `Data updated ${shortText} ago (${lastUpdatedUtc})`,
  };
}

export function ContextBar({
  manifest,
  context,
  route,
  draftCount,
  appBasePath,
  onContextChange,
  onNavigate,
}: ContextBarProps) {
  const isNarrow = useIsNarrow(479);
  const isCompactDesktop = useIsNarrow(1023);
  const baseHref = appBasePath ?? resolveAppBasePath();
  const makeHref = (id: AppRoute) => `${baseHref}${routeToRelativePath(id)}`;
  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, id: AppRoute) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(id);
  };

  const rankKeys = [
    ...RANK_ORDER.filter((k) => k in manifest.ranks),
    ...Object.keys(manifest.ranks).filter((k) => !RANK_ORDER.includes(k)),
  ];

  const timeframeKeys = Object.keys(manifest.timeframes).sort(
    (a, b) => Number(a) - Number(b),
  );

  const freshness = getFreshnessSummary(
    manifest.last_updated_utc || manifest.generated_at_utc,
  );

  return (
    <header className="sticky top-0 z-40 h-[52px] md:h-[56px] border-b border-[#2A3650] bg-[#1B2438]/95 backdrop-blur">
      <div className="mx-auto flex h-full max-w-[1200px] flex-nowrap items-center justify-between gap-1.5 px-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <a
            href={makeHref("tier-list")}
            onClick={(e) => handleNavClick(e, "tier-list")}
            className="inline-flex min-h-[44px] items-center whitespace-nowrap text-sm sm:text-base font-bold tracking-tight text-[#F8FAFC] hover:text-[#38BDF8]"
          >
            <span className="hidden min-[420px]:inline md:hidden lg:inline text-[#FBBF24] mr-1">
              MLBB
            </span>
            <span>DraftIQ</span>
          </a>

          <nav
            aria-label="Primary desktop"
            className="hidden md:flex items-center gap-0.5 lg:gap-1"
          >
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = route === id;
              return (
                <a
                  key={id}
                  href={makeHref(id)}
                  aria-current={active ? "page" : undefined}
                  onClick={(e) => handleNavClick(e, id)}
                  className={`inline-flex min-h-[44px] items-center gap-1 lg:gap-1.5 rounded-lg px-1.5 lg:px-2.5 text-xs lg:text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#131A2A] text-[#FBBF24] border border-[#2A3650]"
                      : "text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#131A2A]/60"
                  }`}
                >
                  <Icon className="hidden lg:block h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                  {id === "draft" && draftCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-[#38BDF8]/20 px-1.5 py-0.5 text-[11px] font-bold text-[#38BDF8] tabular-nums">
                      {draftCount}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
          <select
            aria-label="Rank tier"
            value={context.rank}
            onChange={(e) =>
              onContextChange({ ...context, rank: e.target.value })
            }
            className="h-[44px] min-h-[44px] max-w-[104px] min-[390px]:max-w-[116px] md:max-w-[108px] lg:max-w-none truncate rounded-lg border border-[#2A3650] bg-[#131A2A] px-2 text-xs sm:text-sm font-medium text-[#F8FAFC]"
          >
            {rankKeys.map((key) => {
              const full = manifest.rank_labels[key] ?? key;
              const short = SHORT_RANK_LABELS[key] ?? full;
              return (
                <option key={key} value={key}>
                  {isNarrow || isCompactDesktop ? short : full}
                </option>
              );
            })}
          </select>

          <select
            aria-label="Timeframe"
            value={String(context.days)}
            onChange={(e) =>
              onContextChange({ ...context, days: Number(e.target.value) })
            }
            className="h-[44px] min-h-[44px] rounded-lg border border-[#2A3650] bg-[#131A2A] px-2 text-xs sm:text-sm font-medium text-[#F8FAFC] tabular-nums"
          >
            {timeframeKeys.map((daysKey) => (
              <option key={daysKey} value={daysKey}>
                {daysKey}d
              </option>
            ))}
          </select>

          <a
            href={makeHref("status")}
            title={freshness.label}
            aria-label={freshness.label}
            onClick={(e) => handleNavClick(e, "status")}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#2A3650] bg-[#131A2A] px-2 text-xs font-medium text-[#F8FAFC] hover:border-[#38BDF8] whitespace-nowrap"
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${freshness.dotClass}`}
              aria-hidden="true"
            />
            <span className="tabular-nums">
              {freshness.shortText}
              <span className="hidden min-[400px]:inline"> ago</span>
            </span>
          </a>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="View MrOffscreenMVP on GitHub"
            aria-label="View MrOffscreenMVP on GitHub"
            className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#2A3650] bg-[#131A2A] px-2.5 text-[#CBD5E1] transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8]"
          >
            <GitHubIcon className="h-4 w-4 shrink-0" />
          </a>
        </div>
      </div>
    </header>
  );
}
