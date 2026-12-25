import { normalizeLaneSlug } from "./lanes";
import type { HeroRecord, LaneSlug } from "./types";

export interface HeroSearchMatch {
  tier: 0 | 1 | 2;
  score: number;
  isFuzzy: boolean;
  matchedField: "name" | "speciality";
}

export interface RankedHeroResult<T> {
  item: T;
  match: HeroSearchMatch | null;
  inActiveLane: boolean;
}

export interface FilterAndRankResult<T> {
  results: RankedHeroResult<T>[];
  hasCrossLaneMatches: boolean;
  hasOnlyFuzzyMatches: boolean;
}

export interface FilterAndRankOptions {
  activeLane?: LaneSlug | "all";
  roleFilter?: string;
  includeSpeciality?: boolean;
  tieBreak?: (a: HeroRecord, b: HeroRecord) => number;
}

export function normalizeSearchText(value: string): string {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function compactSearchText(value: string): string {
  return normalizeSearchText(value).replace(/\s+/g, "");
}

/**
 * Optimal string alignment (restricted Damerau-Levenshtein) supporting
 * insertions, deletions, substitutions, and adjacent transpositions.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost, // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1); // transposition
      }
      dp[i][j] = best;
    }
  }
  return dp[m][n];
}

function maxAllowedDistance(queryLen: number): number {
  if (queryLen <= 2) return 0;
  if (queryLen <= 4) return 1;
  if (queryLen <= 7) return 2;
  return 3;
}

export function matchHeroSearch(
  hero: HeroRecord,
  rawQuery: string,
  options?: { includeSpeciality?: boolean },
): HeroSearchMatch | null {
  const normQuery = normalizeSearchText(rawQuery);
  const compactQuery = normQuery.replace(/\s+/g, "");
  if (!compactQuery) {
    return { tier: 0, score: 0, isFuzzy: false, matchedField: "name" };
  }

  const normName = normalizeSearchText(hero.name);
  const compactName = normName.replace(/\s+/g, "");
  const nameTokens = normName.split(/\s+/).filter(Boolean);

  // Tier 0: Exact, prefix, word-prefix, substring
  if (normName === normQuery || compactName === compactQuery) {
    return { tier: 0, score: 0, isFuzzy: false, matchedField: "name" };
  }
  if (normName.startsWith(normQuery) || compactName.startsWith(compactQuery)) {
    return {
      tier: 0,
      score: 1 + (compactName.length - compactQuery.length) * 0.01,
      isFuzzy: false,
      matchedField: "name",
    };
  }
  const tokenPrefixIdx = nameTokens.findIndex((tok) => tok.startsWith(compactQuery));
  if (tokenPrefixIdx >= 0) {
    return {
      tier: 0,
      score: 2 + tokenPrefixIdx * 0.1,
      isFuzzy: false,
      matchedField: "name",
    };
  }
  const subIdx = normName.indexOf(normQuery);
  const compactSubIdx = compactName.indexOf(compactQuery);
  if (subIdx >= 0 || compactSubIdx >= 0) {
    const pos = subIdx >= 0 ? subIdx : compactSubIdx;
    return {
      tier: 0,
      score: 3 + pos * 0.05,
      isFuzzy: false,
      matchedField: "name",
    };
  }

  // Optional speciality substring match (used in Hero Explorer)
  if (options?.includeSpeciality) {
    const specMatch = hero.speciality.some((sp) =>
      normalizeSearchText(sp).includes(normQuery),
    );
    if (specMatch) {
      return { tier: 0, score: 5, isFuzzy: false, matchedField: "speciality" };
    }
  }

  // Tier 1: Acronym / initials match (e.g., "yss" -> "Yi Sun-shin")
  if (nameTokens.length >= 2 && compactQuery.length >= 2) {
    const initials = nameTokens.map((tok) => tok[0]).join("");
    if (initials === compactQuery || initials.startsWith(compactQuery)) {
      return {
        tier: 1,
        score: initials === compactQuery ? 0 : 1,
        isFuzzy: false,
        matchedField: "name",
      };
    }
  }

  // Tier 2: Bounded typo-tolerant Damerau-Levenshtein match
  const maxDist = maxAllowedDistance(compactQuery.length);
  if (maxDist === 0) {
    return null;
  }

  let bestDist = Infinity;
  let bestLenRatio = 1;

  const candidates = [compactName, ...nameTokens];
  for (const cand of candidates) {
    if (!cand) continue;
    // Skip wildly mismatched lengths to eliminate gibberish hits
    if (Math.abs(cand.length - compactQuery.length) > maxDist + 2) {
      continue;
    }
    const dist = damerauLevenshtein(compactQuery, cand);
    const ratio = dist / Math.max(cand.length, compactQuery.length);
    if (dist <= maxDist && ratio <= 0.52) {
      if (dist < bestDist || (dist === bestDist && ratio < bestLenRatio)) {
        bestDist = dist;
        bestLenRatio = ratio;
      }
    }
  }

  // Prefix-window fuzzy match for partial misspelled queries (e.g. "valntin" -> "valentina")
  if (compactName.length > compactQuery.length && compactQuery.length >= 4) {
    const windowStr = compactName.slice(0, compactQuery.length);
    const pDist = damerauLevenshtein(compactQuery, windowStr);
    const pRatio = pDist / compactQuery.length;
    if (pDist <= Math.min(2, maxDist) && pRatio <= 0.45) {
      const weighted = pDist + 0.25;
      if (weighted < bestDist || (weighted === bestDist && pRatio < bestLenRatio)) {
        bestDist = weighted;
        bestLenRatio = pRatio;
      }
    }
  }

  if (bestDist < Infinity) {
    return {
      tier: 2,
      score: bestDist + bestLenRatio * 0.1,
      isFuzzy: true,
      matchedField: "name",
    };
  }

  return null;
}

export function heroMatchesLane(hero: HeroRecord, lane: LaneSlug | "all"): boolean {
  if (lane === "all") return true;
  return hero.lanes.some(
    (l) => (normalizeLaneSlug(l) ?? l.trim().toLowerCase()) === lane,
  );
}

/**
 * Filter & rank heroes while ALWAYS bypassing the lane filter when a search
 * query is entered (so searching "Akai" while on "Jungle" still finds Akai).
 * Explicit role filters remain active.
 */
export function filterAndRankHeroes<T>(
  items: readonly T[],
  getHero: (item: T) => HeroRecord | undefined,
  rawQuery: string,
  options: FilterAndRankOptions = {},
): FilterAndRankResult<T> {
  const activeLane = options.activeLane ?? "all";
  const roleFilter = options.roleFilter ?? "all";
  const hasQuery = compactSearchText(rawQuery).length > 0;

  const matched: RankedHeroResult<T>[] = [];
  let hasCrossLaneMatches = false;
  let hasExactOrAcronym = false;

  for (const item of items) {
    const hero = getHero(item);
    if (!hero) continue;

    if (roleFilter !== "all" && !hero.roles.includes(roleFilter)) {
      continue;
    }

    const inActiveLane = heroMatchesLane(hero, activeLane);
    if (!hasQuery) {
      if (!inActiveLane) continue;
      matched.push({ item, match: null, inActiveLane });
      continue;
    }

    const match = matchHeroSearch(hero, rawQuery, {
      includeSpeciality: options.includeSpeciality,
    });
    if (!match) continue;

    if (!inActiveLane && activeLane !== "all") {
      hasCrossLaneMatches = true;
    }
    if (!match.isFuzzy) {
      hasExactOrAcronym = true;
    }
    matched.push({ item, match, inActiveLane });
  }

  if (hasQuery) {
    matched.sort((a, b) => {
      const ma = a.match!;
      const mb = b.match!;
      if (ma.tier !== mb.tier) return ma.tier - mb.tier;
      // Within exact/acronym or fuzzy tier, keep significant score gaps first
      if (Math.abs(ma.score - mb.score) > 0.25) return ma.score - mb.score;
      // Prioritize in-lane heroes ahead of cross-lane heroes when equally strong matches
      if (a.inActiveLane !== b.inActiveLane) return a.inActiveLane ? -1 : 1;
      if (ma.score !== mb.score) return ma.score - mb.score;
      if (options.tieBreak) {
        const ha = getHero(a.item);
        const hb = getHero(b.item);
        if (ha && hb) {
          const tb = options.tieBreak(ha, hb);
          if (tb !== 0) return tb;
        }
      }
      return 0;
    });
  }

  return {
    results: matched,
    hasCrossLaneMatches,
    hasOnlyFuzzyMatches: hasQuery && matched.length > 0 && !hasExactOrAcronym,
  };
}
