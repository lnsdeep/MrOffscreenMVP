import * as Popover from "@radix-ui/react-popover";
import {
  Activity,
  CalendarClock,
  Database,
  ExternalLink,
  HelpCircle,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import { getFreshnessSummary } from "../components/ContextBar";
import { GITHUB_REPO_URL, GitHubIcon } from "../components/GitHubIcon";
import type {
  BootBundle,
  ManifestDataFreshness,
  ManifestFileStat,
  ManifestModelStat,
  ManifestTrainingConfig,
} from "../data/types";

interface StatusViewProps {
  bundle: BootBundle;
}

const DEFAULT_ACTIONS_URL =
  "https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/weekly_refresh.yml";

const ACTIONS_URL =
  (import.meta.env.VITE_GITHUB_ACTIONS_URL as string | undefined) ||
  DEFAULT_ACTIONS_URL;

const BOOT_BUDGET_BYTES = 200 * 1024;

function getSeasonDay(seasonStartIso: string): number | null {
  const parsed = Date.parse(seasonStartIso);
  if (Number.isNaN(parsed)) {
    return null;
  }
  const diffDays = Math.floor((Date.now() - parsed) / 86400000);
  return Math.max(1, diffDays + 1);
}

function getFreshnessStatusLabel(ageDays: number, shortText: string): string {
  if (shortText === "N/A") {
    return "Unknown";
  }
  if (ageDays > 14) {
    return "Stale";
  }
  if (ageDays >= 8) {
    return "Aging";
  }
  return "Healthy";
}

function daysAgoFromDate(dateStr?: string): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr.length === 10 ? `${dateStr}T00:00:00Z` : dateStr);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, Math.floor((Date.now() - parsed) / 86400000));
}

function getModelRefreshStatus(
  freshness: ManifestDataFreshness | undefined,
  heroCount: number,
  trainedAtUtc?: string,
): {
  label: string;
  badgeClass: string;
  reason: string;
} {
  const matchupAge = daysAgoFromDate(
    freshness?.matchups_snapshot_date || trainedAtUtc,
  );
  const patchAge = daysAgoFromDate(freshness?.latest_patch_published_iso);
  const covered = freshness?.matchups_hero_count ?? heroCount;
  const total = freshness?.total_hero_count ?? heroCount;

  if (covered < total) {
    return {
      label: "Refresh Recommended",
      badgeClass:
        "border-[#FBBF24]/40 bg-[#78350F]/30 text-[#FEF3C7]",
      reason: `Deep matchups cover ${covered}/${total} heroes. Run seasonal_static_sync.yml (sync_matchups=true) once the new hero settles in ranked play.`,
    };
  }
  if (freshness?.is_stale_vs_patch) {
    return {
      label: "Refresh Recommended",
      badgeClass:
        "border-[#FBBF24]/40 bg-[#78350F]/30 text-[#FEF3C7]",
      reason: `Matchup snapshot predates ${freshness.latest_patch_title || "the latest patch"}. Wait 7–14 days post-patch for 30d data to settle, then run seasonal_static_sync.yml.`,
    };
  }
  if (matchupAge !== null && matchupAge >= 30) {
    return {
      label: "Refresh Recommended",
      badgeClass:
        "border-[#FBBF24]/40 bg-[#78350F]/30 text-[#FEF3C7]",
      reason: `Deep matchup snapshot is ${matchupAge} days old (≥ 30d cycle). Run seasonal_static_sync.yml (30d Mythic+ window) to capture current meta shifts.`,
    };
  }
  if (patchAge !== null && patchAge < 14 && freshness?.latest_patch_title) {
    return {
      label: "Post-Patch Settling",
      badgeClass:
        "border-[#38BDF8]/40 bg-[#0C4A6E]/30 text-[#E0F2FE]",
      reason: `${freshness.latest_patch_title} dropped ${patchAge}d ago, so 30d matchups still mix pre- and post-patch games. Refresh again once the patch matures (14–30d post-patch).`,
    };
  }
  return {
    label: "Fresh",
    badgeClass: "border-[#34D399]/40 bg-[#064E3B]/30 text-[#A7F3D0]",
    reason:
      "Deep matchups are up to date (< 30d old) and post-date the latest official patch. Next recommended refresh: monthly or 14 days after the next balance patch.",
  };
}

function formatTrainingSummary(cfg: ManifestTrainingConfig | undefined): string {
  if (!cfg) {
    return "Kit-Ridge + ALS latent factor model";
  }
  const days = cfg.matchup_days?.length
    ? `${cfg.matchup_days.join("/")}d`
    : "30d";
  const ranks = cfg.matchup_ranks?.length
    ? cfg.matchup_ranks.join("/")
    : "mythic/honor/glory";
  const minApp =
    typeof cfg.min_appearance_rate === "number"
      ? `${(cfg.min_appearance_rate * 100).toFixed(1)}% min pick`
      : "min pick filter";
  const folds = cfg.cv_folds ? `${cfg.cv_folds}-fold CV` : "grouped CV";
  const cap =
    typeof cfg.max_abs_lift === "number"
      ? `reject >±${Math.round(cfg.max_abs_lift * 100)}%`
      : "outlier filter";
  return `${days} ${ranks} · ${minApp} · ${cap} · ${folds}`;
}

function MetricDefinitionPopover({
  label,
  title,
  description,
}: {
  label: string;
  title: string;
  description: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Explain ${title}`}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#2A3650] bg-[#131A2A] px-2.5 text-xs font-semibold text-[#CBD5E1] transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8]"
        >
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-72 rounded-xl border border-[#2A3650] bg-[#1B2438] p-3 text-xs text-[#F8FAFC] shadow-2xl"
        >
          <div className="mb-1 font-bold text-[#38BDF8]">{title}</div>
          <p className="leading-relaxed text-[#CBD5E1]">{description}</p>
          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ModelCalibrationCard({
  title,
  stat,
}: {
  title: string;
  stat: ManifestModelStat;
}) {
  const beatsBaseline = stat.val_rmse <= stat.baseline_rmse;
  return (
    <div className="space-y-2 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#F8FAFC]">{title}</h3>
        <span className="font-mono-nums rounded-full border border-[#2A3650] bg-[#131A2A] px-2 py-0.5 text-[11px] font-semibold text-[#94A3B8]">
          {stat.observed_edges.toLocaleString("en-US")} observed edges
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
          <div className="text-[11px] text-[#94A3B8]">Val RMSE</div>
          <div className="font-mono-nums text-sm font-bold text-[#F8FAFC]">
            {stat.val_rmse.toFixed(4)}
          </div>
        </div>

        <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
          <div className="text-[11px] text-[#94A3B8]">Baseline RMSE</div>
          <div
            className={`font-mono-nums text-sm font-bold ${
              beatsBaseline ? "text-[#34D399]" : "text-[#CBD5E1]"
            }`}
          >
            {stat.baseline_rmse.toFixed(4)}
          </div>
        </div>

        <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
          <div className="text-[11px] text-[#94A3B8]">Val MAE</div>
          <div className="font-mono-nums text-sm font-bold text-[#F8FAFC]">
            {stat.val_mae.toFixed(4)}
          </div>
        </div>

        <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
          <div className="text-[11px] text-[#94A3B8]">Sign Accuracy</div>
          <div className="font-mono-nums text-sm font-bold text-[#34D399]">
            {(stat.sign_accuracy * 100).toFixed(1)}%
          </div>
        </div>
      </div>
    </div>
  );
}

interface IntegrityCardItem {
  key: string;
  path: string;
  loadMode: "Eager" | "Lazy";
  rows: number | null;
  bytes: number | null;
  gzipBytes: number;
  sha256Prefix: string | null;
}

export function StatusView({ bundle }: StatusViewProps) {
  const { manifest } = bundle;
  const freshness = getFreshnessSummary(
    manifest.last_updated_utc || manifest.generated_at_utc,
  );
  const freshnessStatus = getFreshnessStatusLabel(
    freshness.ageDays,
    freshness.shortText,
  );
  const seasonDay = getSeasonDay(manifest.season_start_iso);
  const bootKib = (manifest.boot_gzip_bytes / 1024).toFixed(1);
  const withinBudget = manifest.boot_gzip_bytes < BOOT_BUDGET_BYTES;

  const counterModel = manifest.model_metrics.counter_model;
  const synergyModel = manifest.model_metrics.synergy_model;
  const modelFreshness = manifest.model_metrics.data_freshness;
  const trainingCfg = manifest.model_metrics.training_config;
  const matchupAgeDays = daysAgoFromDate(modelFreshness?.matchups_snapshot_date);
  const rankStatsAgeDays = daysAgoFromDate(
    modelFreshness?.rank_stats_snapshot_date,
  );
  const modelTrainedAt =
    manifest.model_metrics.generated_at_utc || manifest.generated_at_utc;
  const modelTrainedAgeDays = daysAgoFromDate(modelTrainedAt);
  const patchAgeDays = daysAgoFromDate(
    modelFreshness?.latest_patch_published_iso,
  );
  const refreshStatus = getModelRefreshStatus(
    modelFreshness,
    manifest.hero_count,
    modelTrainedAt,
  );

  const fileOrder = [
    "heroes",
    "tier_lists",
    "matrices",
    "hero_details",
    "hero_builds",
  ];
  const orderedFileKeys = [
    ...fileOrder.filter((k) => k in manifest.files),
    ...Object.keys(manifest.files).filter((k) => !fileOrder.includes(k)),
  ];

  const integrityCards: IntegrityCardItem[] = [
    {
      key: "manifest",
      path: "data/web/manifest.min.json",
      loadMode: "Eager",
      rows: manifest.hero_count,
      bytes: null,
      gzipBytes: manifest.boot_gzip_bytes,
      sha256Prefix: null,
    },
    ...orderedFileKeys.map((key) => {
      const stat: ManifestFileStat = manifest.files[key];
      return {
        key,
        path: stat.path,
        loadMode: (
          key === "hero_details" || key === "hero_builds" ? "Lazy" : "Eager"
        ) as "Eager" | "Lazy",
        rows: stat.rows,
        bytes: stat.bytes,
        gzipBytes: stat.gzip_bytes,
        sha256Prefix: stat.sha256.slice(0, 12),
      };
    }),
  ];

  return (
    <div className="space-y-4">
      <section
        aria-label="Data Freshness and Model Trust Header"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 sm:p-4"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#34D399]" aria-hidden="true" />
          <h1 className="text-lg font-bold text-[#F8FAFC]">
            Data Freshness &amp; Model Trust
          </h1>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#2A3650] bg-[#0B0F19] px-3 py-1 text-xs font-semibold text-[#F8FAFC]">
          <span
            className={`h-2 w-2 rounded-full ${freshness.dotClass}`}
            aria-hidden="true"
          />
          <span>
            Status: {freshnessStatus} ({freshness.shortText} ago)
          </span>
        </span>
      </section>

      {/* Card 1: Data Freshness & Season Context */}
      <section
        aria-label="Data Freshness and Season Context"
        className="space-y-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 sm:p-4"
      >
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#F8FAFC]">
            Data Freshness &amp; Season Context
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
            title={manifest.last_updated_utc}
          >
            <div className="text-xs text-[#94A3B8]">Last Data Sync</div>
            <div className="mt-0.5 font-mono-nums text-xs sm:text-sm font-semibold text-[#F8FAFC] break-all">
              {manifest.last_updated_utc}
            </div>
            <div className="mt-1 text-[11px] text-[#34D399]">
              Updated {freshness.shortText} ago
            </div>
          </div>

          <div
            className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
            title={manifest.generated_at_utc}
          >
            <div className="text-xs text-[#94A3B8]">Web Bundle Built</div>
            <div className="mt-0.5 font-mono-nums text-xs sm:text-sm font-semibold text-[#F8FAFC] break-all">
              {manifest.generated_at_utc}
            </div>
            <div className="mt-1 text-[11px] text-[#94A3B8]">
              Deterministic static export
            </div>
          </div>

          <div
            className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
            title={manifest.season_start_iso}
          >
            <div className="text-xs text-[#94A3B8]">Season Clock</div>
            <div className="mt-0.5 font-mono-nums text-xs sm:text-sm font-semibold text-[#F8FAFC] break-all">
              {manifest.season_start_iso}
            </div>
            <div className="mt-1 font-mono-nums text-[11px] text-[#FBBF24]">
              {seasonDay !== null ? `Season Day ${seasonDay}` : "Active Season"}{" "}
              · {manifest.hero_count} Heroes
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A3650] bg-[#0B0F19] px-3 py-2 text-xs">
          <span className="text-[#94A3B8]">
            Eager Boot Payload (4 files combined)
          </span>
          <span
            className={`font-mono-nums font-bold ${
              withinBudget ? "text-[#34D399]" : "text-[#FBBF24]"
            }`}
          >
            {bootKib} KiB gz / 200.0 KiB budget
          </span>
        </div>
      </section>

      {/* Card 2: Model Calibration */}
      <section
        aria-label="Model Calibration"
        className="space-y-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#F8FAFC]">
              Model Calibration ({trainingCfg?.cv_folds ? `${trainingCfg.cv_folds}-Fold ` : ""}Held-Out Raw Edge CV)
            </h2>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${refreshStatus.badgeClass}`}
          >
            Model: {refreshStatus.label}
          </span>
        </div>

        <div
          aria-label="Model Age and Refresh Guidance"
          className="space-y-2 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3 text-xs"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
              <div className="text-[11px] text-[#94A3B8]">Model Trained</div>
              <div className="font-mono-nums text-xs font-bold text-[#F8FAFC]">
                {modelTrainedAt ? modelTrainedAt.slice(0, 10) : "Unknown"}
                {modelTrainedAgeDays !== null ? ` (${modelTrainedAgeDays}d ago)` : ""}
              </div>
            </div>
            <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
              <div className="text-[11px] text-[#94A3B8]">Deep Matchups Data</div>
              <div className="font-mono-nums text-xs font-bold text-[#F8FAFC]">
                {modelFreshness?.matchups_snapshot_date || "Unknown"}
                {matchupAgeDays !== null ? ` (${matchupAgeDays}d old)` : ""}
              </div>
            </div>
            <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
              <div className="text-[11px] text-[#94A3B8]">Rank Stats Data</div>
              <div className="font-mono-nums text-xs font-bold text-[#F8FAFC]">
                {modelFreshness?.rank_stats_snapshot_date || "Unknown"}
                {rankStatsAgeDays !== null ? ` (${rankStatsAgeDays}d old)` : ""}
              </div>
            </div>
            <div className="rounded-lg border border-[#2A3650] bg-[#131A2A] p-2">
              <div className="text-[11px] text-[#94A3B8]">Latest Patch</div>
              <div className="font-mono-nums text-xs font-bold text-[#F8FAFC]">
                {modelFreshness?.latest_patch_title
                  ? modelFreshness.latest_patch_title.replace(/\s*PATCH NOTES\s*/i, "")
                  : "Unknown"}
                {patchAgeDays !== null ? ` (${patchAgeDays}d ago)` : ""}
              </div>
            </div>
          </div>
          <div className="text-[11px] text-[#94A3B8]">
            <strong className="text-[#CBD5E1]">Training Window:</strong>{" "}
            {formatTrainingSummary(trainingCfg)}
          </div>
          <p className="leading-relaxed text-[#CBD5E1]">{refreshStatus.reason}</p>
        </div>

        <div className="space-y-2.5">
          {counterModel && (
            <ModelCalibrationCard title="Counter Model" stat={counterModel} />
          )}
          {synergyModel && (
            <ModelCalibrationCard title="Synergy Model" stat={synergyModel} />
          )}
        </div>

        <p className="rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3 text-xs leading-relaxed text-[#CBD5E1]">
          Validation metrics are evaluated strictly on held-out raw Moonton
          GMS matchup edges (with zero mirrored-pair or prior leakage).{" "}
          <strong className="text-[#CCFBF1]">Official GMS</strong> badges mark
          direct empirical Moonton win-rate edges, while{" "}
          <strong className="text-[#F8FAFC]">Kit Model Est.</strong> badges
          mark unrecorded pairs imputed via our Kit-Feature Ridge + ALS latent
          factor model.
        </p>

        <div className="flex flex-wrap gap-2">
          <MetricDefinitionPopover
            label="RMSE & Baseline"
            title="Root Mean Squared Error (RMSE)"
            description="Measures prediction error on held-out win-rate lift (clipped to ±0.15). Lower than Baseline RMSE means the Kit-Ridge + ALS model beats predicting the global mean lift."
          />
          <MetricDefinitionPopover
            label="MAE"
            title="Mean Absolute Error (MAE)"
            description="Average absolute difference between predicted matchup lift and observed GMS win-rate lift (e.g., 0.0304 ≈ ±3.0% win-rate lift)."
          />
          <MetricDefinitionPopover
            label="Sign Accuracy"
            title="Direction / Sign Accuracy"
            description="Percentage of held-out matchups where the model correctly predicts whether a hero has a positive (+) or negative (−) matchup edge."
          />
        </div>
      </section>

      {/* Card 3: Refresh Cadence & Manual Trigger */}
      <section
        aria-label="Refresh Cadence and Manual Trigger"
        className="space-y-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 sm:p-4"
      >
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#F8FAFC]">
            Refresh Cadence &amp; Manual Trigger
          </h2>
        </div>

        <ul className="space-y-1.5 text-xs text-[#CBD5E1]">
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 py-2">
            <span className="font-semibold text-[#F8FAFC]">
              Weekly Rank Stats &amp; Tier List (+ Model Refit)
            </span>
            <span className="font-mono-nums text-[#38BDF8]">
              Sundays 01:30 UTC
            </span>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 py-2">
            <span className="font-semibold text-[#F8FAFC]">
              Diff-Only Hero Images (Web Export Only)
            </span>
            <span className="font-mono-nums text-[#38BDF8]">
              Sundays 03:00 UTC
            </span>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 py-2">
            <span className="font-semibold text-[#F8FAFC]">
              Reference Items, Builds &amp; Patches (No Model Retrain)
            </span>
            <span className="font-mono-nums text-[#38BDF8]">
              Wednesdays 02:00 UTC
            </span>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-3 py-2">
            <span className="font-semibold text-[#F8FAFC]">
              Seasonal Static, Combos &amp; 30d Deep Matchups
            </span>
            <span className="font-mono-nums text-[#FBBF24]">
              Manual patch trigger
            </span>
          </li>
        </ul>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={ACTIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-4 text-xs sm:text-sm font-semibold text-[#38BDF8] transition-colors hover:bg-[#38BDF8]/25"
          >
            <span>Open GitHub Actions Manual Refresh</span>
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#2A3650] bg-[#0B0F19] px-4 text-xs sm:text-sm font-semibold text-[#F8FAFC] transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8]"
          >
            <GitHubIcon className="h-4 w-4 shrink-0" />
            <span>View on GitHub</span>
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </section>

      {/* Card 4: Bundle Integrity */}
      <section
        aria-label="Bundle Integrity"
        className="space-y-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 sm:p-4"
      >
        <div className="flex items-center gap-2">
          <PackageCheck className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#F8FAFC]">
            Bundle Integrity (data/web/*.min.json)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {integrityCards.map((item) => (
            <article
              key={item.key}
              className="space-y-1.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-nums text-xs font-bold text-[#F8FAFC]">
                  {item.key}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none ${
                    item.loadMode === "Lazy"
                      ? "border border-[#FBBF24]/40 bg-[#78350F]/30 text-[#FEF3C7]"
                      : "bg-[#0F766E] text-[#CCFBF1]"
                  }`}
                >
                  {item.loadMode}
                </span>
              </div>

              <div className="truncate font-mono-nums text-[11px] text-[#94A3B8]">
                {item.path}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-nums text-[11px] text-[#CBD5E1]">
                {item.rows !== null && (
                  <span>
                    {item.key === "manifest" ? "Heroes" : "Rows"}:{" "}
                    {item.rows.toLocaleString("en-US")}
                  </span>
                )}
                {item.bytes !== null && (
                  <span>Raw: {(item.bytes / 1024).toFixed(1)} KiB</span>
                )}
                <span className="text-[#34D399]">
                  {item.key === "manifest" ? "Boot Total" : "Gzip"}:{" "}
                  {(item.gzipBytes / 1024).toFixed(1)} KiB gz
                </span>
              </div>

              <div className="font-mono-nums text-[11px] text-[#94A3B8]">
                {item.sha256Prefix
                  ? `SHA-256: ${item.sha256Prefix}…`
                  : "Index & Model Metrics Manifest"}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Card 5: Data Sources & Credits */}
      <section
        aria-label="Data Sources and Credits"
        className="space-y-3 rounded-xl border border-[#2A3650] bg-[#131A2A] p-3 sm:p-4"
      >
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#F8FAFC]">
            Data Sources &amp; Attribution
          </h2>
        </div>
        <ul className="space-y-2 text-xs leading-relaxed text-[#CBD5E1]">
          <li className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2.5">
            <strong className="text-[#F8FAFC]">
              Moonton / Mobile Legends: Bang Bang
            </strong>{" "}
            — Primary official hero catalog, skills, relations, rank win/pick/ban
            rates, matchups, equipment/emblem/spell catalogs, patch notes &amp;
            assets. All game data and artwork © Moonton.
          </li>
          <li className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2.5">
            <a
              href="https://mobile-legends.fandom.com/wiki/Mobile_Legends:_Bang_Bang_Wiki"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#38BDF8] hover:underline"
            >
              Mobile Legends: Bang Bang Wiki (Fandom)
            </a>{" "}
            — Community-maintained reference gap-fillers: equipment gold costs
            &amp; recipes, battle spell cooldowns, and universal Tier 1–3 emblem
            talents.
          </li>
          <li className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2.5">
            <a
              href="https://mlbbhub.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#38BDF8] hover:underline"
            >
              MLBB Hub (mlbbhub.com)
            </a>{" "}
            — Curated full 6-item hero builds, core highlights, emblems, talents,
            battle spells &amp; situational flex swaps (<code>flexItems</code> with
            exact item replacement &amp; trigger explanations) across all{" "}
            {bundle.manifest.hero_count} heroes.
          </li>
          <li className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-2.5">
            <a
              href="https://mlbbcore.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#FBBF24] hover:underline"
            >
              MLBB Core (mlbbcore.com)
            </a>{" "}
            — Secondary ranked hero core build win-rate &amp; pick-rate reference
            stats, mapped back onto official Moonton and Fandom catalog IDs.
          </li>
        </ul>
      </section>
    </div>
  );
}
