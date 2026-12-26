import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ShieldAlert,
  ShoppingBag,
} from "lucide-react";
import { useState } from "react";
import { getLaneLabel } from "../data/lanes";
import type {
  HeroRecord,
  LaneSlug,
  ManifestData,
} from "../data/types";
import {
  type FightPlanSummary,
  type FightPlanTarget,
  getMatchupLabelText,
} from "../engine/fightPlan";
import { heroSlug } from "../state/router";
import { HeroAvatar } from "./HeroAvatar";
import { RefIcon } from "./HeroBuildsSection";
import { LaneIcon } from "./LaneIcon";
import { ProvenanceBadge } from "./ProvenanceBadge";

interface FightPlanPanelProps {
  plan: FightPlanSummary;
  manifest: ManifestData;
  appBasePath: string;
  loadingBuilds: boolean;
  buildsReady: boolean;
  onOpenHeroBuilds?: (hero: HeroRecord, lane: LaneSlug) => void;
  onOpenBuildLab?: (query: string) => void;
  onOpenArmoryItems?: () => void;
}

function formatEdgePct(val: number): string {
  const pct = val * 100;
  if (Math.abs(pct) < 0.05) return "0.0%";
  const fixed = pct.toFixed(1);
  if (pct > 0) return `+${fixed}%`;
  return `${fixed}%`;
}

function targetToneClasses(label: FightPlanTarget["label"]): {
  badge: string;
  border: string;
  pillText: string;
} {
  switch (label) {
    case "strong":
      return {
        badge: "bg-[#064E3B]/50 text-[#34D399] border-[#34D399]/35",
        border: "border-[#34D399]/30 hover:border-[#34D399]/70",
        pillText: "text-[#34D399]",
      };
    case "edge":
      return {
        badge: "bg-[#0C4A6E]/45 text-[#38BDF8] border-[#38BDF8]/35",
        border: "border-[#38BDF8]/25 hover:border-[#38BDF8]/65",
        pillText: "text-[#38BDF8]",
      };
    case "threat":
      return {
        badge: "bg-[#881337]/50 text-[#FDA4AF] border-[#FB7185]/40",
        border: "border-[#FB7185]/35 hover:border-[#FB7185]/75",
        pillText: "text-[#FDA4AF]",
      };
    case "watch":
      return {
        badge: "bg-[#78350F]/45 text-[#FEF3C7] border-[#FBBF24]/35",
        border: "border-[#FBBF24]/30 hover:border-[#FBBF24]/70",
        pillText: "text-[#FBBF24]",
      };
    default:
      return {
        badge: "bg-[#131A2A] text-[#CBD5E1] border-[#2A3650]",
        border: "border-[#2A3650] hover:border-[#38BDF8]/60",
        pillText: "text-[#94A3B8]",
      };
  }
}

function EnemyTargetLink({
  target,
  appBasePath,
  onOpenHeroBuilds,
}: {
  target: FightPlanTarget;
  appBasePath: string;
  onOpenHeroBuilds?: (hero: HeroRecord, lane: LaneSlug) => void;
}) {
  const tone = targetToneClasses(target.label);
  const targetLane = target.enemyLane ?? ("mid" as LaneSlug);
  const slug = heroSlug(target.enemy.name);

  return (
    <a
      href={`${appBasePath}heroes/${slug}/`}
      onClick={(e) => {
        if (!onOpenHeroBuilds) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onOpenHeroBuilds(target.enemy, targetLane);
      }}
      className={`flex min-h-[44px] items-center gap-2 rounded-lg border bg-[#131A2A] px-2 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${tone.border}`}
    >
      <HeroAvatar
        hero={target.enemy}
        preferredKind="squarehead"
        sizeClass="h-8 w-8"
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate text-xs font-semibold text-[#F8FAFC]">
              {target.enemy.name}
            </span>
            {target.enemyLane && (
              <span className="shrink-0 text-[10px] font-medium uppercase text-[#94A3B8]">
                {getLaneLabel(target.enemyLane, true)}
              </span>
            )}
          </div>
          <span
            className={`shrink-0 rounded border px-1.5 py-0.5 font-mono-nums text-[10px] font-bold ${tone.badge}`}
          >
            {formatEdgePct(target.netEdge)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] leading-tight text-[#94A3B8]">
          <span className={`font-semibold ${tone.pillText}`}>
            {getMatchupLabelText(target.label)}
          </span>
          <ProvenanceBadge observed={target.observed} />
        </div>
        {target.fitTags.length > 0 && (
          <div className="truncate text-[10px] leading-tight text-[#CBD5E1]">
            {target.fitTags.join(" · ")}
          </div>
        )}
      </div>
    </a>
  );
}

export function FightPlanPanel({
  plan,
  manifest,
  appBasePath,
  loadingBuilds,
  buildsReady,
  onOpenHeroBuilds,
  onOpenBuildLab,
  onOpenArmoryItems,
}: FightPlanPanelProps) {
  const [checklistOpen, setChecklistOpen] = useState(
    plan.allyCount === 0 && plan.enemyCount > 0,
  );

  if (plan.enemyCount === 0) {
    return (
      <div className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-4 text-center text-xs text-[#94A3B8]">
        Pick one or more Red (Enemy) heroes above to unlock each Blue hero&apos;s
        Focus, Avoid, and Counter-Item plan.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Status & Provenance Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A3650] bg-[#0B0F19] px-2.5 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 font-semibold tabular-nums ${
              plan.isComplete5v5
                ? "border-[#34D399]/40 bg-[#064E3B]/40 text-[#34D399]"
                : "border-[#FBBF24]/35 bg-[#78350F]/30 text-[#FEF3C7]"
            }`}
          >
            {plan.isComplete5v5
              ? "5v5 Draft Ready"
              : `${plan.allyCount}/5 Blue · ${plan.enemyCount}/5 Red`}
          </span>
          <span className="text-[#94A3B8]">
            Tap any hero to open full builds &amp; kit.
          </span>
        </div>
        <span className="rounded border border-[#FBBF24]/35 bg-[#78350F]/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#FEF3C7]">
          Matchup + Rule-Based Fit
        </span>
      </div>

      {/* Per-Ally Matchup & Counter-Item Cards */}
      {plan.allyPlans.length === 0 ? (
        <div className="rounded-lg border border-[#2A3650] bg-[#0B0F19] p-3 text-center text-xs text-[#94A3B8]">
          Pick Blue (Ally) heroes above to see personalized Focus, Avoid, and
          item swaps for each hero. Team counter-items are listed below.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          {plan.allyPlans.map((allyPlan) => {
            const slug = heroSlug(allyPlan.ally.name);
            return (
              <article
                key={allyPlan.allyId}
                aria-label={`Fight plan for ${allyPlan.ally.name}`}
                className="flex flex-col gap-2.5 rounded-xl border border-[#2A3650] bg-[#0B0F19] p-2.5"
              >
                {/* Clickable Ally Header -> Full Hero Page */}
                <a
                  href={`${appBasePath}heroes/${slug}/`}
                  onClick={(e) => {
                    if (!onOpenHeroBuilds) return;
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onOpenHeroBuilds(allyPlan.ally, allyPlan.assignedLane);
                  }}
                  className="group flex min-h-[44px] items-center gap-2.5 rounded-lg border border-[#2A3650]/80 bg-[#131A2A] px-2.5 py-1.5 transition-colors hover:border-[#38BDF8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
                >
                  <HeroAvatar
                    hero={allyPlan.ally}
                    preferredKind="squarehead"
                    sizeClass="h-10 w-10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-[#F8FAFC] group-hover:text-[#38BDF8]">
                        {allyPlan.ally.name}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#38BDF8]">
                        <LaneIcon
                          lane={allyPlan.assignedLane}
                          manifest={manifest}
                          size={12}
                        />
                        {getLaneLabel(allyPlan.assignedLane, true)}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[#94A3B8]">
                      {allyPlan.ally.roles.join(" / ")}
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-[#38BDF8]">
                    <span>Builds</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </a>

                {/* Focus Targets (Top 2-3) */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#34D399]">
                    <Crosshair className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Focus ({allyPlan.focusTargets.length})</span>
                  </div>
                  {allyPlan.focusTargets.length === 0 ? (
                    <p className="rounded-lg border border-[#2A3650]/70 bg-[#131A2A]/60 px-2.5 py-2 text-[11px] text-[#94A3B8]">
                      No favorable duels — play around teammates and objectives.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {allyPlan.focusTargets.map((target) => (
                        <EnemyTargetLink
                          key={`focus-${allyPlan.allyId}-${target.enemyId}`}
                          target={target}
                          appBasePath={appBasePath}
                          onOpenHeroBuilds={onOpenHeroBuilds}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Avoid / Watch Out Targets (Top 1-2) */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#FDA4AF]">
                    <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Avoid / Watch Out ({allyPlan.avoidTargets.length})</span>
                  </div>
                  {allyPlan.avoidTargets.length === 0 ? (
                    <p className="rounded-lg border border-[#2A3650]/70 bg-[#131A2A]/60 px-2.5 py-2 text-[11px] text-[#94A3B8]">
                      No major bad matchups in this enemy draft.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {allyPlan.avoidTargets.map((target) => (
                        <EnemyTargetLink
                          key={`avoid-${allyPlan.allyId}-${target.enemyId}`}
                          target={target}
                          appBasePath={appBasePath}
                          onOpenHeroBuilds={onOpenHeroBuilds}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Counter-Item Swaps tailored to THIS ally hero */}
                <div className="mt-auto space-y-1.5 border-t border-[#2A3650] pt-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#38BDF8]">
                      <ShoppingBag className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Counter-Items for {allyPlan.ally.name}</span>
                    </span>
                    <span className="text-[9px] font-semibold uppercase tracking-wide text-[#94A3B8]">
                      Rule-Based
                    </span>
                  </div>

                  {!buildsReady && loadingBuilds ? (
                    <p className="text-[11px] text-[#94A3B8]">
                      Loading recommended build swaps…
                    </p>
                  ) : allyPlan.buildSwaps.length === 0 ? (
                    <p className="text-[11px] text-[#94A3B8]">
                      {buildsReady
                        ? "No extra item swaps needed against this enemy comp."
                        : "Build swaps unavailable offline — check team checklist below."}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {allyPlan.buildSwaps.map((sw) => (
                        <div
                          key={`${allyPlan.allyId}-${sw.targetItem.equipId}`}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-[#2A3650] bg-[#131A2A] p-2 text-[11px]"
                        >
                          <RefIcon
                            localPath={sw.targetItem.icon}
                            iconUrl={sw.targetItem.iconUrl}
                            alt={sw.targetItem.name}
                            appBasePath={appBasePath}
                            className="h-8 w-8"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            {sw.status === "covered" ? (
                              <div className="font-semibold text-[#34D399]">
                                ✓ Covered: {sw.targetItem.name}
                              </div>
                            ) : (
                              <div className="text-[#F8FAFC]">
                                <span className="text-[#94A3B8]">
                                  Swap{" "}
                                  {sw.replaceItem?.name ??
                                    `Slot ${(sw.replaceIndex ?? 0) + 1}`}
                                </span>{" "}
                                →{" "}
                                <span className="font-bold text-[#34D399]">
                                  {sw.targetItem.name}
                                </span>
                              </div>
                            )}
                            <div className="text-[10px] leading-snug text-[#94A3B8]">
                              {sw.targetItem.tag} · vs{" "}
                              <strong className="text-[#FDA4AF]">
                                {sw.reasons.join(", ")}
                              </strong>
                            </div>
                          </div>
                          {sw.status === "swap" && sw.buildQuery && (
                            <a
                              href={`${appBasePath}build/${sw.buildQuery}`}
                              onClick={(e) => {
                                if (!onOpenBuildLab) return;
                                if (
                                  e.metaKey ||
                                  e.ctrlKey ||
                                  e.shiftKey ||
                                  e.altKey ||
                                  e.button !== 0
                                )
                                  return;
                                e.preventDefault();
                                onOpenBuildLab(sw.buildQuery!);
                              }}
                              className="inline-flex min-h-[36px] shrink-0 items-center rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2 text-[10px] font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
                            >
                              Build Lab →
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Secondary Collapsible Team Counter-Item Checklist */}
      {plan.checklist.length > 0 && (
        <div className="rounded-xl border border-[#2A3650] bg-[#0B0F19]">
          <button
            type="button"
            aria-expanded={checklistOpen || plan.allyPlans.length === 0}
            onClick={() => setChecklistOpen((v) => !v)}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-[#F8FAFC] hover:text-[#38BDF8]"
          >
            <span className="inline-flex items-center gap-1.5">
              <ShoppingBag className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
              <span>Team Counter-Item Checklist ({plan.checklist.length})</span>
            </span>
            {checklistOpen || plan.allyPlans.length === 0 ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
            )}
          </button>

          {(checklistOpen || plan.allyPlans.length === 0) && (
            <div className="space-y-2 border-t border-[#2A3650] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                <span>
                  Official item passives recommended against locked Red team.
                </span>
                {onOpenArmoryItems && (
                  <a
                    href={`${appBasePath}armory/items/`}
                    onClick={(e) => {
                      if (
                        e.metaKey ||
                        e.ctrlKey ||
                        e.shiftKey ||
                        e.altKey ||
                        e.button !== 0
                      )
                        return;
                      e.preventDefault();
                      onOpenArmoryItems();
                    }}
                    className="font-semibold text-[#38BDF8] hover:underline"
                  >
                    Browse all items →
                  </a>
                )}
              </div>

              {plan.checklist.map((rec) => (
                <article
                  key={rec.equipId}
                  className="flex items-start gap-2.5 rounded-xl border border-[#2A3650] bg-[#131A2A] p-2.5"
                >
                  <RefIcon
                    localPath={rec.icon}
                    iconUrl={rec.iconUrl}
                    alt={rec.name}
                    appBasePath={appBasePath}
                    className="h-10 w-10"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#F8FAFC]">
                          {rec.name}
                        </span>
                        <span className="rounded border border-[#34D399]/35 bg-[#064E3B]/40 px-1.5 py-0.5 text-[10px] font-semibold text-[#34D399]">
                          {rec.tag}
                        </span>
                      </div>
                      {rec.gold !== null && (
                        <span className="font-mono-nums text-xs font-semibold text-[#FBBF24]">
                          {rec.gold.toLocaleString("en-US")}g
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-snug text-[#CBD5E1]">
                      {rec.passiveSummary}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#94A3B8]">
                      <span>
                        vs{" "}
                        <strong className="text-[#FDA4AF]">
                          {rec.reasons.join(", ")}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      {rec.suggestedBuyers.length > 0 ? (
                        <span>
                          Buy on:{" "}
                          <strong className="text-[#38BDF8]">
                            {rec.suggestedBuyers.map((h) => h.name).join(", ")}
                          </strong>
                        </span>
                      ) : (
                        <span>Best for: {rec.recommendedFor}</span>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
