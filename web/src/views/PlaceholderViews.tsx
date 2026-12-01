import { ArrowRight, CheckCircle2, ShieldCheck, Users } from "lucide-react";
import type { AppRoute, BootBundle } from "../data/types";

export function HeroesPlaceholderView({
  bundle,
  onNavigate,
}: {
  bundle: BootBundle;
  onNavigate: (route: AppRoute) => void;
}) {
  return (
    <section
      aria-label="Hero Explorer Preview"
      className="space-y-4 rounded-xl border border-[#2A3650] bg-[#131A2A] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#FBBF24]" aria-hidden="true" />
          <h1 className="text-lg font-bold text-[#F8FAFC]">
            Hero &amp; Matchup Explorer
          </h1>
        </div>
        <span className="rounded-full border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-2.5 py-0.5 text-xs font-semibold text-[#FBBF24]">
          Batch 5 Preview
        </span>
      </div>

      <p className="text-sm text-[#94A3B8]">
        The searchable <strong className="text-[#F8FAFC]">{bundle.manifest.hero_count}-hero</strong>{" "}
        explorer grid, kit ratings, and lazy-loaded{" "}
        <code className="text-[#F8FAFC]">hero_details.min.json</code> sheet will
        arrive in Batch 5 (<code className="text-[#F8FAFC]">F4-S4</code>). Boot
        payload stays under{" "}
        <span className="font-mono-nums text-[#F8FAFC]">
          {(bundle.manifest.boot_gzip_bytes / 1024).toFixed(1)} KiB
        </span>{" "}
        gzipped by deferring hero details until Tab 3 detail click.
      </p>

      <button
        type="button"
        onClick={() => onNavigate("tier-list")}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-4 text-sm font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
      >
        <span>Browse Heroes in Meta Tier List</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}

export function StatusPlaceholderView({
  bundle,
  onNavigate,
}: {
  bundle: BootBundle;
  onNavigate: (route: AppRoute) => void;
}) {
  const { manifest } = bundle;
  const counterModel = manifest.model_metrics.counter_model;
  const synergyModel = manifest.model_metrics.synergy_model;

  return (
    <section
      aria-label="Data Freshness and Model Trust"
      className="space-y-4 rounded-xl border border-[#2A3650] bg-[#131A2A] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#34D399]" aria-hidden="true" />
          <h1 className="text-lg font-bold text-[#F8FAFC]">
            Data Freshness &amp; Model Trust
          </h1>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-[#34D399]/40 bg-[#064E3B]/40 px-2.5 py-0.5 text-xs font-semibold text-[#34D399]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Manifest Live</span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-3 space-y-1 text-xs">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">
            Freshness &amp; Season
          </h2>
          <p className="text-[#94A3B8]">
            Last Data Sync:{" "}
            <span className="font-mono-nums text-[#F8FAFC]">
              {manifest.last_updated_utc}
            </span>
          </p>
          <p className="text-[#94A3B8]">
            Bundle Built:{" "}
            <span className="font-mono-nums text-[#F8FAFC]">
              {manifest.generated_at_utc}
            </span>
          </p>
          <p className="text-[#94A3B8]">
            Season Start:{" "}
            <span className="font-mono-nums text-[#F8FAFC]">
              {manifest.season_start_iso}
            </span>{" "}
            · Heroes:{" "}
            <span className="font-mono-nums text-[#F8FAFC]">
              {manifest.hero_count}
            </span>
          </p>
          <p className="text-[#94A3B8]">
            Boot Payload:{" "}
            <span className="font-mono-nums text-[#34D399]">
              {(manifest.boot_gzip_bytes / 1024).toFixed(1)} KiB gz
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-3 space-y-1.5 text-xs">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">
            Model Calibration (Held-Out CV)
          </h2>
          {counterModel && (
            <p className="text-[#94A3B8]">
              Counter ({counterModel.observed_edges.toLocaleString()} edges):
              RMSE{" "}
              <span className="font-mono-nums text-[#F8FAFC]">
                {counterModel.val_rmse.toFixed(4)}
              </span>{" "}
              · Sign Acc{" "}
              <span className="font-mono-nums text-[#34D399]">
                {(counterModel.sign_accuracy * 100).toFixed(1)}%
              </span>
            </p>
          )}
          {synergyModel && (
            <p className="text-[#94A3B8]">
              Synergy ({synergyModel.observed_edges.toLocaleString()} edges):
              RMSE{" "}
              <span className="font-mono-nums text-[#F8FAFC]">
                {synergyModel.val_rmse.toFixed(4)}
              </span>{" "}
              · Sign Acc{" "}
              <span className="font-mono-nums text-[#34D399]">
                {(synergyModel.sign_accuracy * 100).toFixed(1)}%
              </span>
            </p>
          )}
          <p className="text-[#94A3B8]">
            Full Bundle Integrity &amp; Cadence view lands in Batch 5 (
            <code className="text-[#F8FAFC]">F4-S4</code>).
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onNavigate("tier-list")}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-4 text-sm font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
      >
        <span>Return to Meta Tier List</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}
