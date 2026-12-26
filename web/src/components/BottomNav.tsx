import { BarChart3, Package, Shield, SlidersHorizontal, Swords, Users } from "lucide-react";
import { resolveAppBasePath } from "../data/loader";
import type { AppRoute } from "../data/types";
import { routeToRelativePath } from "../state/router";

interface BottomNavProps {
  route: AppRoute;
  draftCount: number;
  appBasePath?: string;
  onNavigate: (route: AppRoute) => void;
}

const ITEMS: ReadonlyArray<{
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

export function BottomNav({
  route,
  draftCount,
  appBasePath,
  onNavigate,
}: BottomNavProps) {
  const baseHref = appBasePath ?? resolveAppBasePath();
  return (
    <nav
      aria-label="Primary"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[#2A3650] bg-[#1B2438]/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid h-[60px] grid-cols-6">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = route === id;
          return (
            <a
              key={id}
              href={`${baseHref}${routeToRelativePath(id)}`}
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                  return;
                }
                e.preventDefault();
                onNavigate(id);
              }}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium transition-colors ${
                active
                  ? "text-[#FBBF24]"
                  : "text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {id === "draft" && draftCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#38BDF8] px-1 text-[10px] font-bold text-[#0B0F19] tabular-nums">
                    {draftCount}
                  </span>
                )}
              </span>
              <span>{label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
