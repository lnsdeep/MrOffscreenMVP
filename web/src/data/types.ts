export type AppRoute = "tier-list" | "draft" | "heroes" | "armory" | "build" | "status";

export type ArmorySection = "items" | "spells" | "emblems";

export type TierLetter = "S+" | "S" | "A" | "B" | "C" | "D";

export type LaneSlug = "exp" | "mid" | "roam" | "jungle" | "gold";

export type HeroImageKind = "head" | "squarehead" | "head_big" | "portrait";

export interface HeroRecord {
  id: number;
  name: string;
  roles: string[];
  lanes: string[];
  primary_lane: string;
  speciality: string[];
  difficulty: number;
  ability: [number, number, number, number];
  skill_tags: string[];
  head_url: string;
  images: Partial<Record<HeroImageKind, string>>;
}

export type HeroesBundle = Record<string, HeroRecord>;

export interface ManifestLaneEntry {
  icon: string;
  name: string;
}

export interface ManifestFileStat {
  path: string;
  rows: number;
  bytes: number;
  gzip_bytes: number;
  sha256: string;
}

export interface ManifestModelStat {
  observed_edges: number;
  val_rmse: number;
  val_mae: number;
  baseline_rmse: number;
  sign_accuracy: number;
  spearman_rho?: number;
  hero_top5_rho?: number;
  hero_top5_ndcg5?: number;
  hero_top5_n_heroes?: number;
  blend_weight?: number;
  symmetry_max_error?: number;
  elapsed_seconds?: number;
  unobserved_stats?: Record<string, number>;
}

export interface ManifestTrainingConfig {
  architecture?: string;
  matchup_ranks?: string[];
  matchup_days?: number[];
  subhero_ranks?: string[];
  subhero_days?: number[];
  subhero_weight?: number;
  min_appearance_rate?: number;
  max_abs_lift?: number;
  cv_folds?: number;
  seed?: number;
  counter_params?: {
    features?: string;
    ridge_alpha: number;
    latent_rank?: number;
    latent_reg?: number;
    censor_lambda?: number;
    blend_weight?: number;
    als_rank?: number;
    als_reg?: number;
  };
  synergy_params?: {
    features?: string;
    ridge_alpha: number;
    latent_rank?: number;
    latent_reg?: number;
    censor_lambda?: number;
    blend_weight?: number;
    als_rank?: number;
    als_reg?: number;
  };
  gbdt_params?: {
    n_estimators: number;
    max_depth: number;
    learning_rate: number;
    reg_lambda: number;
    min_child_weight: number;
  };
}

export interface ManifestDataFreshness {
  matchups_snapshot_date?: string;
  rank_stats_snapshot_date?: string;
  latest_patch_title?: string;
  latest_patch_published_iso?: string;
  matchups_hero_count?: number;
  total_hero_count?: number;
  is_stale_vs_patch?: boolean;
}

export interface ManifestData {
  generated_at_utc: string;
  last_updated_utc: string;
  season_start_time_ms: number | null;
  season_start_iso: string;
  ranks: Record<string, number>;
  rank_labels: Record<string, string>;
  timeframes: Record<string, string>;
  roles: Record<string, string>;
  lanes: Record<string, ManifestLaneEntry>;
  hero_count: number;
  model_metrics: {
    generated_at_utc?: string;
    hero_count?: number;
    total_directed_pairs?: number;
    counter_model?: ManifestModelStat;
    synergy_model?: ManifestModelStat;
    training_config?: ManifestTrainingConfig;
    data_freshness?: ManifestDataFreshness;
  };
  boot_gzip_bytes: number;
  files: Record<string, ManifestFileStat>;
}

export interface TierSliceColumns {
  hero_id: number[];
  win_rate_i: number[];
  pick_rate_i: number[];
  ban_rate_i: number[];
  smoothed_wr_i: number[];
  meta_score_i: number[];
  tier: TierLetter[];
}

export interface TierListsBundle {
  rate_scale: number;
  pick_scale: number;
  score_scale: number;
  slices: Record<string, TierSliceColumns>;
}

export interface TierRow {
  hero_id: number;
  win_rate: number;
  pick_rate: number;
  ban_rate: number;
  smoothed_win_rate: number;
  meta_score: number;
  meta_rank: number;
  tier: TierLetter;
  match_presence: number;
  contest_rate: number;
}

export interface MatrixOverrideColumns {
  ia: number[];
  ib: number[];
  delta: number[];
}

export interface MatricesBundle {
  hero_ids: number[];
  scale: number;
  counter_base: number[];
  synergy_base: number[];
  counter_observed_bits: string;
  synergy_observed_bits: string;
  slice_overrides: Record<
    string,
    {
      counter: MatrixOverrideColumns;
      synergy: MatrixOverrideColumns;
    }
  >;
}

export interface HeroSkill {
  index: string;
  name: string;
  cd: string;
  cost: string;
  desc: string;
  icon_url: string;
  tags: string[];
}

export interface HeroRelation {
  target_id: number;
  desc: string;
}

export interface HeroComboStep {
  id: string;
  name: string;
  icon_url: string;
  label: string;
}

export interface HeroCombo {
  combo_id: string;
  title: string;
  desc: string;
  skill_ids: string[];
  steps?: HeroComboStep[];
}

export interface HeroDetailRecord {
  story: string;
  skills: HeroSkill[];
  relations: {
    strong: HeroRelation[];
    weak: HeroRelation[];
    assist: HeroRelation[];
  };
  combos: HeroCombo[];
}

export type HeroDetailsBundle = Record<string, HeroDetailRecord>;

export interface BuildItemRef {
  id: number;
  name: string;
  gold: number | null;
  tier: string;
  cat: string;
  icon: string;
  icon_url: string;
  stats: string;
  passive: string;
  status: "exact_id" | "name_alias" | "hero_exclusive" | "unmapped" | string;
}

export interface BuildEmblemRef {
  id: number;
  name: string;
  attr: string;
  icon: string;
  icon_url: string;
}

export interface BuildTalentRef {
  id: string;
  name: string;
  tier: number;
  desc: string;
  icon_url: string;
}

export interface BuildSpellRef {
  id: number;
  name: string;
  cd: number | null;
  desc: string;
  icon: string;
  icon_url: string;
}

// [pickRate, winRate, spellId, emblemId, talentIds[], equipIds[]]
export type HeroBuildTuple = [
  number,
  number,
  number | null,
  number | null,
  string[],
  number[],
];

export interface FullBuildFlexItem {
  kind?: "item" | "blessing";
  item_id?: number;
  replace_id?: number | null;
  name?: string;
  replace_name?: string;
  trigger: string;
}

export interface FullHeroBuild {
  slot: number;
  name: string;
  role: string;
  items: number[];
  core: number[];
  spell_id: number | null;
  blessing: string;
  emblem_id: number | null;
  talents: string[];
  flex: FullBuildFlexItem[];
}

export interface HeroFullBuildsBundle {
  source: string;
  source_url: string;
  patch: string;
  day: string;
  heroes: Record<string, FullHeroBuild[]>;
}

export interface HeroBuildsBundle {
  source: string;
  source_url: string;
  day: string;
  updated_at: string;
  is_stale_vs_patch: boolean | null;
  items: Record<string, BuildItemRef>;
  emblems: Record<string, BuildEmblemRef>;
  talents: Record<string, BuildTalentRef>;
  spells: Record<string, BuildSpellRef>;
  heroes: Record<string, Record<string, Record<string, HeroBuildTuple[]>>>;
  full_builds?: HeroFullBuildsBundle;
}

export interface ReferenceItem {
  id: number;
  name: string;
  cat: string;
  tier: string;
  gold: number | null;
  upgrade_cost: number | null;
  built_from: number[];
  builds_into: number[];
  stats: string;
  passive: string;
  salability: string;
  availability: string;
  icon: string;
  icon_url: string;
  source: string;
  is_stale: boolean | null;
  popular_rank?: number | null;
  popular_score?: number;
  hero_count?: number;
  build_count?: number;
  flex_count?: number;
  is_special?: boolean;
}

export interface ReferenceEmblem {
  id: number;
  name: string;
  level: number;
  attr: string;
  icon: string;
  icon_url: string;
  source: string;
}

export interface ReferenceTalent {
  id: string;
  name: string;
  tier: number;
  tier_label: string;
  origin: string;
  desc: string;
  icon_url: string;
  source: string;
  is_stale: boolean | null;
}

export interface ReferenceSpell {
  id: number;
  name: string;
  cd: number | null;
  unlock_level: number | null;
  desc: string;
  icon: string;
  icon_url: string;
  source: string;
  is_stale: boolean | null;
}

export interface ReferenceCatalogBundle {
  generated_at_utc: string;
  latest_patch_title: string;
  latest_patch_date: string;
  items: ReferenceItem[];
  emblems: ReferenceEmblem[];
  talents: ReferenceTalent[];
  spells: ReferenceSpell[];
}

export interface BootBundle {
  manifest: ManifestData;
  heroes: HeroesBundle;
  tierLists: TierListsBundle;
  matrices: MatricesBundle;
}

export interface ContextState {
  rank: string;
  days: number;
}

export type BanLimit = 6 | 8 | 10;

export interface DraftState {
  allyIds: (number | null)[];
  enemyIds: (number | null)[];
  allyLanes: (LaneSlug | null)[];
  enemyLanes: (LaneSlug | null)[];
  bans: number[];
  banLimit: BanLimit;
}

export interface CompositionAnalysis {
  resolvedLanes: LaneSlug[];
  score: number;
  warnings: string[];
}

export interface DraftEvaluation {
  rankTier: string;
  daysWindow: number;
  allyIds: number[];
  enemyIds: number[];
  allyWinProb: number;
  enemyWinProb: number;
  metaEdge: number;
  counterEdge: number;
  synergyEdge: number;
  compEdge: number;
  allyWarnings: string[];
  enemyWarnings: string[];
}

export interface PickRecommendation {
  heroId: number;
  heroName: string;
  roles: string[];
  lanes: string[];
  primaryLane: string;
  tier: TierLetter;
  metaScore: number;
  smoothedWinRate: number;
  avgCounterVsEnemies: number;
  avgSynergyWithAllies: number;
  draftWinProb: number;
  winProbDelta: number;
  observed: boolean;
}

export interface BanRecommendation {
  heroId: number;
  heroName: string;
  roles: string[];
  lanes: string[];
  primaryLane: string;
  tier: TierLetter;
  metaScore: number;
  contestRate: number;
  banRate: number;
  matchPresence: number;
  avgCounterVsAllies: number;
  matchesOpenEnemyLane: boolean;
  banScore: number;
  observed: boolean;
}
