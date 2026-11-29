import { useCallback, useEffect, useState } from "react";
import type { AppRoute } from "../data/types";

const VALID_ROUTES: readonly AppRoute[] = [
  "tier-list",
  "draft",
  "heroes",
  "status",
];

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

export function useHashRoute(): [AppRoute, (next: AppRoute) => void] {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseHashRoute(window.location.hash),
  );

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    const targetHash = routeToHash(next);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute(next);
  }, []);

  return [route, navigate];
}
