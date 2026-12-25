import type {
  BootBundle,
  HeroBuildsBundle,
  HeroDetailsBundle,
  HeroImageKind,
  HeroRecord,
  HeroesBundle,
  LaneSlug,
  ManifestData,
  MatricesBundle,
  MatrixOverrideColumns,
  ReferenceCatalogBundle,
  TierLetter,
  TierListsBundle,
  TierRow,
} from "./types";

let heroDetailsPromise: Promise<HeroDetailsBundle> | null = null;
let heroBuildsPromise: Promise<HeroBuildsBundle> | null = null;
let referenceCatalogPromise: Promise<ReferenceCatalogBundle> | null = null;
let activeAssetBasePath: string | null = null;

export function setActiveMountRoot(mountRoot: string | null): void {
  if (!mountRoot) {
    activeAssetBasePath = null;
    return;
  }
  activeAssetBasePath = mountRoot.endsWith("/") ? mountRoot : `${mountRoot}/`;
}

export function resolveAppBasePath(): string {
  if (typeof document === "undefined") {
    return "./";
  }
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-base"]');
  const raw = meta?.getAttribute("content")?.trim() || "";
  if (!raw) {
    return "./";
  }
  return raw.endsWith("/") ? raw : `${raw}/`;
}

function getDefaultDataBasePath(): string {
  return `${activeAssetBasePath ?? resolveAppBasePath()}data/web`;
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function loadBootBundle(basePath?: string): Promise<BootBundle> {
  const cleanBase = (basePath ?? getDefaultDataBasePath()).replace(/\/+$/, "");
  const [manifest, heroes, tierLists, matrices] = await Promise.all([
    fetchJson<ManifestData>(`${cleanBase}/manifest.min.json`),
    fetchJson<HeroesBundle>(`${cleanBase}/heroes.min.json`),
    fetchJson<TierListsBundle>(`${cleanBase}/tier_lists.min.json`),
    fetchJson<MatricesBundle>(`${cleanBase}/matrices.min.json`),
  ]);
  return { manifest, heroes, tierLists, matrices };
}

export function loadHeroDetails(basePath?: string): Promise<HeroDetailsBundle> {
  if (!heroDetailsPromise) {
    const cleanBase = (basePath ?? getDefaultDataBasePath()).replace(/\/+$/, "");
    heroDetailsPromise = fetchJson<HeroDetailsBundle>(
      `${cleanBase}/hero_details.min.json`,
    ).catch((err) => {
      heroDetailsPromise = null;
      throw err;
    });
  }
  return heroDetailsPromise;
}

export function resetHeroDetailsCache(): void {
  heroDetailsPromise = null;
}

export function loadHeroBuilds(basePath?: string): Promise<HeroBuildsBundle> {
  if (!heroBuildsPromise) {
    const cleanBase = (basePath ?? getDefaultDataBasePath()).replace(/\/+$/, "");
    heroBuildsPromise = fetchJson<HeroBuildsBundle>(
      `${cleanBase}/hero_builds.min.json`,
    ).catch((err) => {
      heroBuildsPromise = null;
      throw err;
    });
  }
  return heroBuildsPromise;
}

export function resetHeroBuildsCache(): void {
  heroBuildsPromise = null;
}

export function loadReferenceCatalog(
  basePath?: string,
): Promise<ReferenceCatalogBundle> {
  if (!referenceCatalogPromise) {
    const cleanBase = (basePath ?? getDefaultDataBasePath()).replace(/\/+$/, "");
    referenceCatalogPromise = fetchJson<ReferenceCatalogBundle>(
      `${cleanBase}/reference_catalog.min.json`,
    ).catch((err) => {
      referenceCatalogPromise = null;
      throw err;
    });
  }
  return referenceCatalogPromise;
}

export function resetReferenceCatalogCache(): void {
  referenceCatalogPromise = null;
}

export function getReferenceIconSrc(
  localPath: string | undefined,
  iconUrl: string | undefined,
  appBasePath = "./",
): string | null {
  const cleanLocal = (localPath || "").trim().replace(/^\/+/, "");
  if (cleanLocal) {
    const base = appBasePath.endsWith("/") ? appBasePath : `${appBasePath}/`;
    return `${base}${cleanLocal}`;
  }
  const cleanUrl = (iconUrl || "").trim();
  return cleanUrl ? cleanUrl : null;
}

export function decodeTierSlice(
  tierLists: TierListsBundle,
  sliceKey: string,
): TierRow[] {
  const slice = tierLists.slices[sliceKey];
  if (!slice) {
    return [];
  }
  const rateScale = tierLists.rate_scale || 10000;
  const pickScale = tierLists.pick_scale || 100000;
  const scoreScale = tierLists.score_scale || 100;
  const count = slice.hero_id.length;
  const rows: TierRow[] = new Array(count);

  for (let i = 0; i < count; i += 1) {
    const win_rate = slice.win_rate_i[i] / rateScale;
    const pick_rate = slice.pick_rate_i[i] / pickScale;
    const ban_rate = slice.ban_rate_i[i] / rateScale;
    const smoothed_win_rate = slice.smoothed_wr_i[i] / rateScale;
    const meta_score = slice.meta_score_i[i] / scoreScale;
    const match_presence = pick_rate * 10;
    const contest_rate = Math.min(1, Math.max(0, match_presence + ban_rate));

    rows[i] = {
      hero_id: slice.hero_id[i],
      win_rate,
      pick_rate,
      ban_rate,
      smoothed_win_rate,
      meta_score,
      meta_rank: i + 1,
      tier: slice.tier[i],
      match_presence,
      contest_rate,
    };
  }
  return rows;
}

const tierLookupCache = new WeakMap<
  TierListsBundle,
  Map<string, Map<number, TierRow>>
>();

export function getTierLookupMap(
  tierLists: TierListsBundle,
  sliceKey: string,
): Map<number, TierRow> {
  let bundleCache = tierLookupCache.get(tierLists);
  if (!bundleCache) {
    bundleCache = new Map<string, Map<number, TierRow>>();
    tierLookupCache.set(tierLists, bundleCache);
  }
  const existing = bundleCache.get(sliceKey);
  if (existing) {
    return existing;
  }

  let rows = decodeTierSlice(tierLists, sliceKey);
  if (rows.length === 0) {
    if (tierLists.slices["glory:7"]?.hero_id.length) {
      rows = decodeTierSlice(tierLists, "glory:7");
    } else {
      const firstValidKey = Object.keys(tierLists.slices).find(
        (key) => (tierLists.slices[key]?.hero_id.length ?? 0) > 0,
      );
      if (firstValidKey) {
        rows = decodeTierSlice(tierLists, firstValidKey);
      }
    }
  }

  const map = new Map<number, TierRow>();
  for (let i = 0; i < rows.length; i += 1) {
    map.set(rows[i].hero_id, rows[i]);
  }
  bundleCache.set(sliceKey, map);
  return map;
}

function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
  }
  return sum / values.length;
}

function zscore(values: number[]): number[] {
  const n = values.length;
  if (n === 0) {
    return [];
  }
  const avg = mean(values);
  let sqDiff = 0;
  for (let i = 0; i < n; i += 1) {
    const d = values[i] - avg;
    sqDiff += d * d;
  }
  const std = Math.sqrt(sqDiff / n);
  if (std <= 1e-12 || Number.isNaN(std)) {
    return new Array(n).fill(0);
  }
  return values.map((v) => (v - avg) / std);
}

export function assignTier(zVal: number): TierLetter {
  if (zVal >= 1.5) return "S+";
  if (zVal >= 0.75) return "S";
  if (zVal >= 0.1) return "A";
  if (zVal >= -0.6) return "B";
  if (zVal >= -1.25) return "C";
  return "D";
}

export interface TierScoreInput {
  hero_id: number;
  win_rate: number;
  pick_rate: number;
  ban_rate: number;
}

/**
 * Exact TypeScript parity implementation of Python `tier_list.py::_score_group`.
 */
export function scoreTierGroup(rows: ReadonlyArray<TierScoreInput>): TierRow[] {
  const n = rows.length;
  if (n === 0) {
    return [];
  }

  const win = new Array<number>(n);
  const pick = new Array<number>(n);
  const ban = new Array<number>(n);

  for (let i = 0; i < n; i += 1) {
    const r = rows[i];
    win[i] = Number.isFinite(r.win_rate) ? r.win_rate : 0.5;
    pick[i] = Math.max(0, Number.isFinite(r.pick_rate) ? r.pick_rate : 0);
    ban[i] = Math.max(0, Number.isFinite(r.ban_rate) ? r.ban_rate : 0);
  }

  const priorAlpha = Math.max(0.004, median(pick) * 0.5);
  const priorWr = mean(win);

  const smoothedRaw = new Array<number>(n);
  const logBan = new Array<number>(n);
  const logPick = new Array<number>(n);

  for (let i = 0; i < n; i += 1) {
    smoothedRaw[i] =
      (pick[i] * win[i] + priorAlpha * priorWr) / (pick[i] + priorAlpha);
    logBan[i] = Math.log1p(ban[i] * 100);
    logPick[i] = Math.log1p(pick[i] * 100);
  }

  const zWin = zscore(smoothedRaw);
  const zBan = zscore(logBan);
  const zPick = zscore(logPick);

  const rawZ = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    rawZ[i] = 0.52 * zWin[i] + 0.3 * zBan[i] + 0.18 * zPick[i];
  }

  const sliceZ = zscore(rawZ);

  const scored = rows.map((r, i) => {
    const metaScore =
      Math.round((100 / (1 + Math.exp(-sliceZ[i] * 1.15))) * 100) / 100;
    const matchPresence = pick[i] * 10;
    const contestRate =
      Math.round(Math.min(1, Math.max(0, matchPresence + ban[i])) * 1e6) / 1e6;
    const smoothedWinRate = Math.round(smoothedRaw[i] * 1e6) / 1e6;
    return {
      row: {
        hero_id: r.hero_id,
        win_rate: win[i],
        pick_rate: pick[i],
        ban_rate: ban[i],
        smoothed_win_rate: smoothedWinRate,
        meta_score: metaScore,
        meta_rank: 0,
        tier: assignTier(sliceZ[i]),
        match_presence: matchPresence,
        contest_rate: contestRate,
      } satisfies TierRow,
      smoothedRaw: smoothedRaw[i],
    };
  });

  scored.sort((a, b) => {
    if (b.row.meta_score !== a.row.meta_score) {
      return b.row.meta_score - a.row.meta_score;
    }
    if (b.smoothedRaw !== a.smoothedRaw) {
      return b.smoothedRaw - a.smoothedRaw;
    }
    return a.row.hero_id - b.row.hero_id;
  });

  return scored.map((entry, idx) => ({
    ...entry.row,
    meta_rank: idx + 1,
  }));
}

export function getTierRowsForView(params: {
  tierLists: TierListsBundle;
  heroes: HeroesBundle;
  sliceKey: string;
  lane: LaneSlug | "all";
  role: string;
  normalizeByRole?: boolean;
}): TierRow[] {
  const {
    tierLists,
    heroes,
    sliceKey,
    lane,
    role,
    normalizeByRole = false,
  } = params;

  const baseRows = decodeTierSlice(tierLists, sliceKey);
  if (baseRows.length === 0) {
    return [];
  }

  let working: TierRow[];
  if (lane !== "all") {
    const laneFiltered = baseRows.filter((row) =>
      heroes[String(row.hero_id)]?.lanes.includes(lane),
    );
    working = scoreTierGroup(laneFiltered);
  } else {
    working = baseRows;
  }

  if (role !== "all") {
    const roleFiltered = working.filter((row) =>
      heroes[String(row.hero_id)]?.roles.includes(role),
    );
    if (lane === "all" && normalizeByRole) {
      working = scoreTierGroup(roleFiltered);
    } else {
      working = roleFiltered;
    }
  }

  return working;
}

export function decodeObservedBitset(base64: string): Uint8Array {
  if (!base64) {
    return new Uint8Array(0);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isEdgeObserved(
  bytes: Uint8Array,
  n: number,
  ia: number,
  ib: number,
): boolean {
  if (ia < 0 || ib < 0 || ia >= n || ib >= n) {
    return false;
  }
  const idx = ia * n + ib;
  const byteIdx = idx >> 3;
  if (byteIdx >= bytes.length) {
    return false;
  }
  return ((bytes[byteIdx] >> (idx & 7)) & 1) === 1;
}

export interface MatrixLookup {
  idToIdx: Map<number, number>;
  n: number;
  counterObsBytes: Uint8Array;
  synergyObsBytes: Uint8Array;
  overrideCache: Map<string, Map<number, number>>;
}

const matrixLookupCache = new WeakMap<MatricesBundle, MatrixLookup>();

function getMatrixLookup(matrices: MatricesBundle): MatrixLookup {
  let cached = matrixLookupCache.get(matrices);
  if (cached) {
    return cached;
  }
  const idToIdx = new Map<number, number>();
  matrices.hero_ids.forEach((hid, idx) => {
    idToIdx.set(hid, idx);
  });
  cached = {
    idToIdx,
    n: matrices.hero_ids.length,
    counterObsBytes: decodeObservedBitset(matrices.counter_observed_bits),
    synergyObsBytes: decodeObservedBitset(matrices.synergy_observed_bits),
    overrideCache: new Map<string, Map<number, number>>(),
  };
  matrixLookupCache.set(matrices, cached);
  return cached;
}

function getOverrideDeltaMap(
  lookup: MatrixLookup,
  matrices: MatricesBundle,
  sliceKey: string,
  kind: "counter" | "synergy",
): Map<number, number> | null {
  const cacheKey = `${sliceKey}:${kind}`;
  let map = lookup.overrideCache.get(cacheKey);
  if (map) {
    return map;
  }
  const slice = matrices.slice_overrides?.[sliceKey];
  if (!slice) {
    return null;
  }
  const cols: MatrixOverrideColumns = slice[kind];
  map = new Map<number, number>();
  for (let k = 0; k < cols.ia.length; k += 1) {
    const flatIdx = cols.ia[k] * lookup.n + cols.ib[k];
    map.set(flatIdx, cols.delta[k]);
  }
  lookup.overrideCache.set(cacheKey, map);
  return map;
}

export interface MatrixScoreResult {
  score: number;
  observed: boolean;
  overridden: boolean;
}

export function getMatrixScore(
  matrices: MatricesBundle,
  kind: "counter" | "synergy",
  aId: number,
  bId: number,
  sliceKey?: string,
): MatrixScoreResult {
  const lookup = getMatrixLookup(matrices);
  const ia = lookup.idToIdx.get(aId);
  const ib = lookup.idToIdx.get(bId);
  if (ia === undefined || ib === undefined || ia === ib) {
    return { score: 0, observed: false, overridden: false };
  }

  const idx = ia * lookup.n + ib;
  const baseArr =
    kind === "counter" ? matrices.counter_base : matrices.synergy_base;
  const baseInt = baseArr[idx] ?? 0;

  let delta = 0;
  let overridden = false;
  if (sliceKey) {
    const overrideMap = getOverrideDeltaMap(lookup, matrices, sliceKey, kind);
    const maybeDelta = overrideMap?.get(idx);
    if (maybeDelta !== undefined) {
      delta = maybeDelta;
      overridden = true;
    }
  }

  const obsBytes =
    kind === "counter" ? lookup.counterObsBytes : lookup.synergyObsBytes;
  const observed = overridden || isEdgeObserved(obsBytes, lookup.n, ia, ib);
  const scale = matrices.scale || 10000;

  return {
    score: (baseInt + delta) / scale,
    observed,
    overridden,
  };
}

function toRelativeAssetUrl(pathStr: string): string {
  if (
    pathStr.startsWith("http://") ||
    pathStr.startsWith("https://") ||
    pathStr.startsWith("/")
  ) {
    return pathStr;
  }
  const stripped = pathStr.replace(/^\.\//, "");
  return `${activeAssetBasePath ?? resolveAppBasePath()}${stripped}`;
}

export function getHeroImageChain(
  hero: HeroRecord | null | undefined,
  preferredKind: HeroImageKind = "squarehead",
): string[] {
  if (!hero) {
    return [];
  }
  const candidates: string[] = [];
  const preferred = hero.images?.[preferredKind];
  if (preferred) {
    candidates.push(toRelativeAssetUrl(preferred));
  }
  if (preferredKind !== "head" && hero.images?.head) {
    candidates.push(toRelativeAssetUrl(hero.images.head));
  }
  if (hero.head_url) {
    candidates.push(hero.head_url);
  }
  return Array.from(new Set(candidates));
}

export function getHeroImage(
  hero: HeroRecord | null | undefined,
  kind: HeroImageKind = "squarehead",
): string | null {
  const chain = getHeroImageChain(hero, kind);
  return chain[0] ?? null;
}
