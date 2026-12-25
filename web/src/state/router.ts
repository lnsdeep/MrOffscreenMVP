import { useCallback, useEffect, useState } from "react";
import { resolveAppBasePath } from "../data/loader";
import type { AppRoute, ArmorySection, LaneSlug } from "../data/types";

const VALID_ROUTES: readonly AppRoute[] = [
  "tier-list",
  "draft",
  "heroes",
  "armory",
  "build",
  "status",
];

const LANE_PATH_MAP: Record<string, LaneSlug> = {
  "exp-lane": "exp",
  "mid-lane": "mid",
  "roam-lane": "roam",
  "jungle-lane": "jungle",
  "gold-lane": "gold",
};

const ARMORY_SECTIONS = new Set<ArmorySection>(["items", "spells", "emblems"]);
const RANK_PATH_SET = new Set(["epic", "legend", "mythic", "honor", "glory", "all"]);

export interface RouteState {
  route: AppRoute;
  heroSlug: string | null;
  lane: LaneSlug | null;
  rank: string | null;
  armorySection?: ArmorySection;
  search?: string;
  focusSection?: "builds" | null;
  preferredLane?: LaneSlug | null;
}

export interface NavigateOptions {
  heroSlug?: string | null;
  armorySection?: ArmorySection;
  search?: string;
  focusSection?: "builds" | null;
  preferredLane?: LaneSlug | null;
}

export function heroSlug(name: string): string {
  return String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, "").split("?")[0].trim().toLowerCase();
  if ((VALID_ROUTES as readonly string[]).includes(cleaned)) {
    return cleaned as AppRoute;
  }
  return "tier-list";
}

export function routeToHash(route: AppRoute): string {
  return `#/${route}`;
}

export function routeToRelativePath(
  route: AppRoute,
  options?: string | null | NavigateOptions,
): string {
  const opts: NavigateOptions =
    typeof options === "string" || options === null || options === undefined
      ? { heroSlug: options ?? null }
      : options;

  if (route === "tier-list") return "";
  if (route === "draft") return "draft/";
  if (route === "status") return "status/";
  if (route === "build") return `build/${opts.search || ""}`;
  if (route === "armory") {
    const sec = opts.armorySection ?? "items";
    return `armory/${sec}/`;
  }
  if (route === "heroes") {
    return opts.heroSlug ? `heroes/${opts.heroSlug}/` : "heroes/";
  }
  return "";
}

/**
 * Determine the mount root pathname (e.g. "/" or "/MrOffscreenMVP/") from a
 * known sub-path, supporting dual-mount static hosting without hardcoding repo names.
 */
export function getMountRootPathname(pathname: string): string {
  const norm = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const match = norm.match(
    /^(.*?)(?:(?:draft|status|build)\/?|(?:armory)(?:\/[^/]+)?\/?|(?:heroes)(?:\/[^/]+)?\/?|(?:tier-list)(?:\/[^/]+)?\/?)$/,
  );
  if (match && match[1]) {
    return match[1].endsWith("/") ? match[1] : `${match[1]}/`;
  }
  return norm || "/";
}

export function parseLocationRoute(pathname: string, hash = ""): RouteState {
  if (hash && /^#\//.test(hash)) {
    const hashRoute = parseHashRoute(hash);
    return { route: hashRoute, heroSlug: null, lane: null, rank: null };
  }

  const root = getMountRootPathname(pathname);
  const rel = pathname.startsWith(root)
    ? pathname.slice(root.length)
    : pathname.replace(/^\/+/, "");
  const segments = rel
    .split("/")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (segments.length === 0) {
    return { route: "tier-list", heroSlug: null, lane: null, rank: null };
  }
  if (segments[0] === "draft") {
    return { route: "draft", heroSlug: null, lane: null, rank: null };
  }
  if (segments[0] === "status") {
    return { route: "status", heroSlug: null, lane: null, rank: null };
  }
  if (segments[0] === "build") {
    return { route: "build", heroSlug: null, lane: null, rank: null };
  }
  if (segments[0] === "armory") {
    const sub = (segments[1] ?? "items") as ArmorySection;
    return {
      route: "armory",
      heroSlug: null,
      lane: null,
      rank: null,
      armorySection: ARMORY_SECTIONS.has(sub) ? sub : "items",
    };
  }
  if (segments[0] === "heroes") {
    return {
      route: "heroes",
      heroSlug: segments[1] ? decodeURIComponent(segments[1]) : null,
      lane: null,
      rank: null,
    };
  }
  if (segments[0] === "tier-list") {
    const sub = segments[1] ?? "";
    if (sub in LANE_PATH_MAP) {
      return {
        route: "tier-list",
        heroSlug: null,
        lane: LANE_PATH_MAP[sub],
        rank: null,
      };
    }
    if (RANK_PATH_SET.has(sub)) {
      return { route: "tier-list", heroSlug: null, lane: null, rank: sub };
    }
    return { route: "tier-list", heroSlug: null, lane: null, rank: null };
  }

  return { route: "tier-list", heroSlug: null, lane: null, rank: null };
}

export function buildAbsoluteRouteUrl(
  mountRoot: string,
  route: AppRoute,
  options?: string | null | NavigateOptions,
): string {
  const cleanRoot = mountRoot.endsWith("/") ? mountRoot : `${mountRoot}/`;
  return `${cleanRoot}${routeToRelativePath(route, options)}`;
}

export function getInitialMountRoot(): string {
  if (typeof window === "undefined") {
    return "/";
  }
  const appBase = resolveAppBasePath();
  if (appBase && appBase !== "./") {
    try {
      const resolved = new URL(appBase, window.location.href);
      return resolved.pathname.endsWith("/")
        ? resolved.pathname
        : `${resolved.pathname}/`;
    } catch {
      // fall through
    }
  }
  return getMountRootPathname(window.location.pathname);
}

export function useAppRoute(): [
  RouteState,
  (next: AppRoute, options?: NavigateOptions) => void,
  string,
] {
  const [mountRoot] = useState<string>(() => getInitialMountRoot());
  const [state, setState] = useState<RouteState>(() => {
    if (typeof window === "undefined") {
      return { route: "tier-list", heroSlug: null, lane: null, rank: null };
    }
    const parsed = parseLocationRoute(window.location.pathname, window.location.hash);
    if (parsed.route === "build") {
      return { ...parsed, search: window.location.search || "" };
    }
    return parsed;
  });

  // Normalize legacy #/... hash URLs into clean path routes with replaceState
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash && /^#\//.test(window.location.hash)) {
      const hashRoute = parseHashRoute(window.location.hash);
      const targetPath = buildAbsoluteRouteUrl(mountRoot, hashRoute);
      window.history.replaceState(
        null,
        "",
        `${targetPath}${window.location.search}`,
      );
      setState({ route: hashRoute, heroSlug: null, lane: null, rank: null });
    }
  }, [mountRoot]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocationRoute(window.location.pathname, window.location.hash);
      setState(
        parsed.route === "build"
          ? { ...parsed, search: window.location.search || "" }
          : parsed,
      );
    };
    const onHashChange = () => {
      if (window.location.hash && /^#\//.test(window.location.hash)) {
        const hashRoute = parseHashRoute(window.location.hash);
        const targetPath = buildAbsoluteRouteUrl(mountRoot, hashRoute);
        window.history.replaceState(
          null,
          "",
          `${targetPath}${window.location.search}`,
        );
        setState({ route: hashRoute, heroSlug: null, lane: null, rank: null });
      }
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [mountRoot]);

  const navigate = useCallback(
    (next: AppRoute, options?: NavigateOptions) => {
      const targetPath = buildAbsoluteRouteUrl(mountRoot, next, options);
      if (typeof window !== "undefined") {
        const currentFull = `${window.location.pathname}${window.location.search}`;
        if (currentFull !== targetPath || window.location.hash) {
          window.history.pushState(null, "", targetPath);
        }
      }
      setState({
        route: next,
        heroSlug: options?.heroSlug ?? null,
        lane: null,
        rank: null,
        armorySection: options?.armorySection ?? "items",
        search: options?.search ?? "",
        focusSection: options?.focusSection ?? null,
        preferredLane: options?.preferredLane ?? null,
      });
    },
    [mountRoot],
  );

  return [state, navigate, mountRoot];
}

export function useHashRoute(): [AppRoute, (next: AppRoute) => void] {
  const [state, navigate] = useAppRoute();
  return [state.route, (next: AppRoute) => navigate(next)];
}
