# MrOffscreenMVP — Product Backlog (`BACKLOG.md`)

**Co-Owners**: Business Analyst & Technical Architect  
**Governance**: `.agents/team/CHARTER.md`, `.agents/team/ROLES.md`, `.agents/team/ARCHITECTURE.md`, `.agents/team/UX_DESIGN.md`  
**Release Rule**: No `git push` is permitted without explicit `APPROVED` status in `.agents/team/QA_GATE.md` from `quality-assurance`.

---

## 1. Status Legend, Definition of Done & Summary

| Status | Meaning |
| :--- | :--- |
| `Backlog` | Defined and scoped, waiting on upstream dependency or sprint scheduling. |
| `Ready` | Dependencies satisfied; ready for assigned owner to implement. |
| `In Progress` | Actively being implemented by the assigned owner(s). |
| `In QA` | Implementation & docs complete; handed off to `quality-assurance` for independent verification. |
| `Approved` | Passed QA verification for the story scope; awaiting final release gate if part of a batch push. |
| `Done` | Verified, approved in `QA_GATE.md`, and integrated. |

### Definition of Done (Every Story)
1. **Technical & Test Verification**: All code, unit tests (`pytest -v`, `npm test`), linters (`ruff check src tests`), and type/build checks (`npm run typecheck && npm run build`) pass cleanly without skipped or relaxed assertions.
2. **Documentation & Agent Context Continuity**: `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` (`ARCHITECTURE.md`, `UX_DESIGN.md`, `BACKLOG.md`, `QA_GATE.md`) are updated in the same deliverable whenever CLI commands, schemas, workflows, UI behaviors, or story statuses change, so future coding sessions do not need to re-read the whole codebase.
3. **Independent QA Sign-Off**: `quality-assurance` verifies all Acceptance Criteria and records `APPROVED` in `.agents/team/QA_GATE.md` before any `git push`.

### Backlog Inventory Summary

| Feature ID | Feature Name | Stories | Tasks | Primary Owners |
| :--- | :--- | :---: | :---: | :--- |
| **F1** | Pipeline Hardening & Weekly/Custom Refresh | 3 | 11 | `data-engineer` |
| **F2** | Analytics Calibration, Model Integrity & Draft Engine | 3 | 9 | `data-science-developer` |
| **F3** | Compact Web Data Contract & Asset Manifest Alignment | 2 | 6 | `data-science-developer`, `data-engineer` |
| **F4** | GitHub Pages Interactive Web App (`web/`) | 5 | 14 | `ui-ux-designer`, `frontend-developer` |
| **F5** | CI/CD Pages Deployment & Independent QA Release Gate | 2 | 9 | `data-engineer`, `frontend-developer`, `ui-ux-designer`, `quality-assurance` |
| **Total** | **5 Features** | **15** | **49** | **All 8 Team Roles** |

> **Scope Note**: The `5 Features, 15 Stories, 49 Tasks` inventory above represents the **active MVP scope** (`F4-S0` and all Batches 1–5 stories `F1-S1`–`F5-S2` are `Done` and `APPROVED` in `QA_GATE.md`). Post-MVP polish items (`6/8/10 Bans + Keyboard-Safe Picker` and `GitHub Repository Link Placements + /llms.txt Discovery`) are tracked in `QA_GATE.md`, and future enhancements are tracked separately in [Section 4: Post-MVP / Extra Features Roadmap](#4-post-mvp--extra-features-roadmap-deferred--post-mvp) as `Deferred / Post-MVP`.

---

## 2. Team Velocity & 5-Batch Execution Plan

```mermaid
flowchart LR
    B1["Batch 1 (M1A, 6 stories): F1-S1, F1-S2, F2-S1..S3, F3-S2"] --> B2["Batch 2 (M1B, 2 stories): F3-S1, F1-S3"]
    B2 --> B3["Batch 3 (M2A, Node 20+, 2 stories): F4-S1, F4-S2"]
    B3 --> B4["Batch 4 (M2B, 1 story): F4-S3"]
    B4 --> B5["Batch 5 (M2C + Gate, 3 stories): F4-S4, F5-S1, F5-S2"]
    B5 --> Push["QA_GATE.md = APPROVED -> git push & Pages Deploy"]
```

*(Prerequisite `F4-S0` — `UX_DESIGN.md` spec & Architect feasibility review — is `Done` and `APPROVED` in `.agents/team/QA_GATE.md` alongside Batch 5 / `F5-S2`.)*

- **Batch 1 — Milestone 1A (6 stories — Parallel DE + DS + Docs, Zero Overlap)**:
  - `data-engineer`: `F1-S1` (`--force` flags & combo error telemetry), `F1-S2` (bounded `MatchupCollector` concurrency & `hero_combos` population), `F3-S2` (`data/README.md` / `README.md` / `AGENTS.md` `<kind>.<ext>` + `export-web` docs).
  - `data-science-developer`: `F2-S1` (`contest_rate` 10-slot calibration), `F2-S2` (raw-only CV non-leakage, `±0.15` clipping, `0.0` synergy fix), `F2-S3` (double jungle/mid, damage balance, & `ally_lanes`/`enemy_lanes` overrides in `DraftEngine`).
  - `domain-expert`: Validates `contest_rate` 10-slot scaling, `±0.15` outlier bounds, and draft composition/flex-lane rules.
- **Batch 2 — Milestone 1B (2 stories — `export-web` Bundle, Refresh Workflows & Mobile-First Spec Alignment — Concludes cleanly here before Batch 3)**:
  - `data-science-developer`: `F3-S1` (`src/mlbb_ds/analytics/web_export.py` + `mlbb-ds export-web` emitting columnar/diff-delta `data/web/*.min.json` incl. `counter_observed_bits` & `synergy_observed_bits`, `< 200 KB` gz boot).
  - `data-engineer`: `F1-S3` (`weekly_refresh.yml` replacing `daily_collect.yml`, `repo-data-write` concurrency locks across `weekly_refresh.yml` / `sync_images.yml` / `seasonal_static_sync.yml`, `build` + `analyze` + `export-web` wiring, and `outputs.data_changed` readiness for Batch 5 `workflow_call`).
  - `ui-ux-designer` + `technical-architect` + `business-analyst`: Mobile-first (`360px`–`390px` primary, desktop progressive enhancement) alignment across `UX_DESIGN.md`, `ARCHITECTURE.md`, `BACKLOG.md`, `README.md`, `data/README.md`, and `AGENTS.md`.
- **Batch 3 — Milestone 2A (`Done` — 2 stories — Node `v20.9.0` / `npm 10.1.0` at `C:\Program Files\nodejs\` — `web/` Scaffold & Tab 1; `APPROVED` in `.agents/team/QA_GATE.md`)**:
  - `frontend-developer` (with `ui-ux-designer` & `domain-expert` review): `F4-S1` (`web/` scaffold using **React + Vite + TS + Tailwind CSS + Radix UI + TanStack Table + Lucide React + native `<select>`/`<button>`**, `base: "./"`, static staging, single-row `360px` Context Bar, hash routing with clean preview placeholders on `#/draft`, `#/heroes`, `#/status`) and `F4-S2` (Tab 1 Meta Tier List `#/tier-list` with Match Presence `pick_rate * 10`, CDN/SVG lane icons, Rank Delta toggle, `[+ Draft]` popover, and 2-row mobile cards).
- **Batch 4 — Milestone 2B (`Done` — 1 dedicated story — TS `DraftEngine` Parity & Tab 2 Draft Room; `APPROVED` in `.agents/team/QA_GATE.md`)**:
  - `frontend-developer` + `data-science-developer` (with `domain-expert` & `ui-ux-designer` review): `F4-S3` (`web/src/engine/draftEngine.ts` Vitest parity within `±0.0005` vs unquantized Python Parquet `DraftEngine` incl. `allyLanes`/`enemyLanes` flex overrides, plus Tab 2 `#/draft` 5v5 Draft Room, stacked rank-aware `6`/`10` Ban Tray, `localStorage` draft persistence, and Counter/Ban Advisor with `Official GMS` vs `Kit Model Est.` provenance badges).
- **Batch 5 — Milestone 2C + Release Gate (`Done` — 3 stories — Tabs 3 & 4, CI/Pages, UX Check & Playwright QA Gate; `APPROVED` in `.agents/team/QA_GATE.md`)**:
  - `frontend-developer`: `F4-S4` (Tab 3 Hero & Matchup Explorer `#/heroes` with `squarehead`→`head` thumbnails and lazy `hero_details.min.json` + Tab 4 Data/Model Freshness `#/status`).
  - `data-engineer` + `frontend-developer` + `ui-ux-designer`: `F5-S1` (`.github/workflows/deploy_pages.yml` with `workflow_call` chaining, `.github/workflows/ci.yml` Node 20 checks, doc sync, and `ui-ux-designer` pre-QA mobile-first `360×800`/`390×844` + desktop `1280×800` UX & WCAG AA sign-off on `web/dist/`).
  - `quality-assurance`: `F5-S2` (full independent verification including Playwright browser/a11y/subpath checks across all 4 tabs at `360×800`, `390×844`, and `1280×800`, writing `APPROVED` or `BLOCKED` in `.agents/team/QA_GATE.md` **before any `git push`**).

---

## 3. Detailed Feature Backlog

---

### Feature F1: Pipeline Hardening & Weekly/Custom Refresh

**Goal**: Make Phase 1 data collection deterministic, failure-transparent, bounded-concurrent, and orchestrated via a weekly automated + rich customizable on-demand GitHub Actions refresh architecture.

#### Story F1-S1: Collector `--force` Flag & Combo Error Telemetry
- **Story**: As a Data Engineer, I want `sync-ranks` and `sync-matchups` to support `--force` (bypassing `CheckpointStore` same-day skips) and `StaticCollector.sync` to surface `hero_combos` fetch failures in `SyncSummary`, so that on-demand refreshes are deterministic and broken combo endpoints are never silently ignored.
- **Owner**: `data-engineer`
- **Reviewers**: `technical-architect`, `quality-assurance`
- **Status**: `Done` *(Batch 1 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: None
- **Tasks**:
  - `F1-S1-T1`: Add `force: bool = False` keyword parameter to `RankTableCollector.sync` and `MatchupCollector.sync` in `src/mlbb_ds/scraper/collectors.py` so `checkpoint.is_done(key) and out_file.exists()` is bypassed when `force=True`; expose `--force` Typer option on `sync-ranks` and `sync-matchups` in `src/mlbb_ds/cli.py`.
  - `F1-S1-T2`: Update `StaticCollector.sync` (`src/mlbb_ds/scraper/collectors.py`) in the `hero_detail` and `sync_combos` blocks so non-circuit-breaker exceptions increment `summary.failed` and set `summary.last_error` (instead of `except Exception: continue`); print `failed` / `last_error` diagnostics and circuit-breaker exit code `2` in `cli.py` `sync_static` / `sync_ranks --auto-static`.
  - `F1-S1-T3`: Add offline `httpx.MockTransport` unit tests in `tests/test_collectors.py` verifying: (1) `RankTableCollector.sync(..., force=True)` and `MatchupCollector.sync(..., force=True)` re-fetch despite existing `checkpoint.json` entries, and (2) `StaticCollector.sync(..., sync_combos=True)` records `summary.failed > 0` and non-empty `summary.last_error` on combo HTTP errors.
  - `F1-S1-T4`: Update `README.md` CLI Quick Reference with `--force` usage for `mlbb-ds sync-ranks` and `mlbb-ds sync-matchups`.
- **Acceptance Criteria**:
  1. Running `mlbb-ds sync-ranks --force` or `mlbb-ds sync-matchups --force` re-fetches and overwrites target raw JSONs even when `checkpoint.json` already marks those keys completed on the same UTC date.
  2. When a `hero_combos` request raises an unexpected error, `StaticCollector.sync` increments `summary.failed` and populates `summary.last_error` while continuing remaining heroes (unless `CircuitBreakerOpenError` aborts).
  3. All existing and new tests in `tests/test_collectors.py` pass offline via `httpx.MockTransport`.
- **QA Gate Verification**:
  - Run `ruff check src tests` (0 errors) and `pytest -v tests/test_collectors.py` (all pass).
  - Inspect `mlbb-ds sync-ranks --help` and `mlbb-ds sync-matchups --help` to confirm `--force` option is documented.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F1-S2: Bounded Concurrency for `MatchupCollector` & `hero_combos` Population
- **Story**: As a Data Engineer, I want `MatchupCollector.sync` to execute per-hero counter/synergy fetches with bounded concurrency governed by `PacingConfig.max_concurrency` and ensure `hero_combos` populates cleanly into `data/processed/hero_combos.{parquet,csv}`, so that deep matchup refreshes finish quickly without triggering Moonton rate alarms and combo data reaches downstream analytics/web bundles.
- **Owner**: `data-engineer`
- **Reviewers**: `technical-architect`, `domain-expert`, `quality-assurance`
- **Status**: `Done` *(Batch 1 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F1-S1`
- **Tasks**:
  - `F1-S2-T1`: Refactor `MatchupCollector.sync` (`src/mlbb_ds/scraper/collectors.py`) to schedule pending `(rank_name, days, hero_id, endpoint_name)` requests using `asyncio.Semaphore(self.pacing.max_concurrency)` with `PoliteGmsClient`, batch checkpoint persistence (`CheckpointStore(..., save=False)` + per-batch `checkpoint.save()`), atomic JSON writes (`write_json_atomic`), and clean `CircuitBreakerOpenError` cancellation/abort handling; expose `--static-combos/--no-static-combos` on `sync-ranks --auto-static`.
  - `F1-S2-T2`: Verify `DatasetBuilder._build_static_tables` (`src/mlbb_ds/dataset/builder.py`) ingests `data/raw/static/combos/<hero_id>.json` records into `hero_combos.{parquet,csv}`; add a fixture-backed unit test in `tests/test_dataset_builder.py` proving `hero_combos` builds > 0 rows with columns `hero_id`, `combo_id`, `title`, `desc`, `skill_ids`.
  - `F1-S2-T3`: Add unit tests in `tests/test_collectors.py` asserting `MatchupCollector.sync` completes all tasks concurrently within `max_concurrency`, skips completed keys when `force=False`, and sets `aborted_by_circuit_breaker=True` when `CircuitBreakerOpenError` occurs.
- **Acceptance Criteria**:
  1. `MatchupCollector.sync` limits in-flight concurrent requests to `<= PacingConfig.max_concurrency` and produces identical raw files and `checkpoint.json` state as sequential execution.
  2. When combo JSON files exist under `data/raw/static/combos/`, `mlbb-ds build` populates `data/processed/hero_combos.{parquet,csv}` with > 0 rows and valid `hero_id`/`combo_id`/`skill_ids`.
- **QA Gate Verification**:
  - Run `pytest -v tests/test_collectors.py tests/test_dataset_builder.py` (all pass).
  - Verify `ruff check src tests` exits 0.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F1-S3: Weekly Automated & Customized On-Demand Refresh Workflows
- **Story**: As a Platform Maintainer, I want `daily_collect.yml` evolved into a weekly scheduled + customizable on-demand refresh workflow (`weekly_refresh.yml`), with `repo-data-write` concurrency locks, `data_changed` job outputs for `workflow_call` readiness, and full `build` + `analyze` + `export-web` execution across `weekly_refresh.yml`, `sync_images.yml`, and `seasonal_static_sync.yml`, so that scheduled and manual refreshes never race on git commits and always keep processed, analytics, and web data synchronized.
- **Owner**: `data-engineer`
- **Reviewers**: `technical-architect`, `domain-expert`, `quality-assurance`
- **Status**: `Done` *(Batch 2 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F1-S1`, `F1-S2`, `F3-S1`
- **Tasks**:
  - `F1-S3-T1`: Replace `.github/workflows/daily_collect.yml` with `.github/workflows/weekly_refresh.yml` featuring a weekly cron (`30 1 * * 0`) and 9 `workflow_dispatch` inputs: `ranks`, `days`, `auto_static`, `sync_combos`, `sync_matchups`, `matchup_ranks`, `matchup_days`, `sync_images`, `force_refresh`.
  - `F1-S3-T2`: Add `concurrency: { group: repo-data-write, cancel-in-progress: false }`, `permissions: { contents: write }`, and `outputs: data_changed: ${{ steps.commit.outputs.changed }}` (preparing Batch 5 `workflow_call` chaining to `deploy_pages.yml`) to `weekly_refresh.yml`, `.github/workflows/sync_images.yml`, and `.github/workflows/seasonal_static_sync.yml`; pass `--force` to `sync-ranks`/`sync-matchups`/`sync-images` when `force_refresh == true`.
  - `F1-S3-T3`: Update `.github/workflows/sync_images.yml` to run `mlbb-ds build`, `mlbb-ds analyze`, and `mlbb-ds export-web` (staging `data/` and `assets/heroes/`), and wire `mlbb-ds build`, `mlbb-ds analyze`, and `mlbb-ds export-web` in `weekly_refresh.yml` and `seasonal_static_sync.yml` before `git commit`.
  - `F1-S3-T4`: Update `README.md` (Automated & Manual Refresh Workflows table), `AGENTS.md` (Repository Structure & Phase 1 cadences), and `.agents/team/ARCHITECTURE.md` (§5.3) to document `weekly_refresh.yml` replacing `daily_collect.yml`, `repo-data-write` concurrency, `data_changed` output, and the `export-web` workflow step.
- **Acceptance Criteria**:
  1. `daily_collect.yml` is removed and `weekly_refresh.yml` parses as valid YAML with weekly cron (`30 1 * * 0`) + all 9 customizable `workflow_dispatch` inputs.
  2. All three data-commit workflows (`weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`) share `concurrency.group = repo-data-write` with `cancel-in-progress: false` and expose `outputs.data_changed` for Batch 5 `deploy_pages.yml` `workflow_call` chaining.
  3. All three workflows run `mlbb-ds build`, `mlbb-ds analyze`, and `mlbb-ds export-web` before committing `data/` (and `assets/heroes/` where applicable).
- **QA Gate Verification**:
  - Validate YAML syntax of all `.github/workflows/*.yml` files via Python `yaml.safe_load`.
  - Audit workflow inputs, flags (`--ranks`, `--days`, `--force`), concurrency groups, `data_changed` outputs, and doc alignment.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

---

### Feature F2: Analytics Calibration, Model Integrity & Draft Engine

**Goal**: Eliminate statistical leakage, scale mismatches, outlier distortion, falsy-zero handling, and draft composition/flex-lane blind spots across Phase 2 analytics.

#### Story F2-S1: Empirical Bayes Tier List `contest_rate` Calibration
- **Story**: As a Data Science Developer & MLBB Domain Expert, I want `tier_list.py` to compute `contest_rate` with `pick_rate` scaled from normalized hero-share (~sum 1.0 across 133 heroes) to 10-slot per-match presence, so that `contest_rate` accurately represents combined pick + ban frequency in ranked matches.
- **Owner**: `data-science-developer`
- **Reviewers**: `domain-expert`, `technical-architect`, `quality-assurance`
- **Status**: `Done` *(Batch 1 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: None
- **Tasks**:
  - `F2-S1-T1`: Confirm 10-slot match-presence scaling (`pick * 10.0 + ban`, clipped to `[0.0, 1.0]`) with `domain-expert` against `data/processed/hero_rank_stats.csv` values, and update `_score_group` in `src/mlbb_ds/analytics/tier_list.py` (line 60) accordingly.
  - `F2-S1-T2`: Add/update unit tests in `tests/test_analytics.py` verifying `contest_rate` uses 10× scaled `pick_rate`, stays within `[0.0, 1.0]`, and preserves tier ordering (`meta_score` 0–100, `S+`..`D`) across global, lane, and role tables.
- **Acceptance Criteria**:
  1. In `data/analytics/tier_lists.{parquet,csv}`, `tier_lists_by_lane.*`, and `tier_lists_by_role.*`, `contest_rate` equals `round(clip(pick_rate * 10.0 + ban_rate, 0.0, 1.0), 6)`.
  2. Average `sum(pick_rate * 10.0)` across a full 133-hero global slice is ~`10.0` (10 picks per match) rather than ~`1.0`, while raw `pick_rate` remains normalized hero share (`sum ≈ 1.0`).
- **QA Gate Verification**:
  - Run `pytest -v tests/test_analytics.py` and run `mlbb-ds analyze` to inspect top-10 `glory` 7d `contest_rate` values for domain plausibility.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F2-S2: Matchup Model CV Non-Leakage, Outlier Clipping & `0.0` Synergy Fix
- **Story**: As a Data Science Developer, I want `matchup_model.py` to split cross-validation strictly on raw observed edges before adding mirrored or soft-prior pairs, clip extreme raw `increase_win_rate` outliers, and treat `0.0` observed synergy lift as present rather than falsy, so that `model_metrics.json` reflects true generalization and `133 × 133` matrices are unbiased.
- **Owner**: `data-science-developer`
- **Reviewers**: `technical-architect`, `domain-expert`, `quality-assurance`
- **Status**: `Done` *(Batch 1 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: None
- **Tasks**:
  - `F2-S2-T1`: Refactor `_fit_hybrid_model` and `_build_training_list` in `src/mlbb_ds/analytics/matchup_model.py` so unordered-pair CV splitting occurs strictly on raw `obs` (`dict[tuple[int, int], float]`); during CV, build `train_pairs` via `_build_training_list(train_obs, ...)` and evaluate `val_pairs` exclusively on held-out raw edges from `val_obs` (no mirrored edges or `hero_relations` soft priors in `val_pairs`).
  - `F2-S2-T2`: Winsorize/clip raw `increase_win_rate` values in `_collect_observed_edges` (`src/mlbb_ds/analytics/matchup_model.py`) to `[-0.15, 0.15]` (or Domain-Expert-approved bounds) before averaging, ensuring both model targets and exported `observed_lift` / `counter_score` / `synergy_score` are bounded.
  - `F2-S2-T3`: Fix `s_obs = synergy_obs.get((i, j)) or synergy_obs.get((j, i))` in `build_matchup_matrices` (`src/mlbb_ds/analytics/matchup_model.py:355`) to explicit `None` checking (`s_obs = synergy_obs.get((i, j)); if s_obs is None: s_obs = synergy_obs.get((j, i))`).
  - `F2-S2-T4`: Add unit tests in `tests/test_analytics.py` asserting: (1) `val_pairs` contains zero mirrored or prior-only pairs and `observed_edges` reflects raw observed count, (2) raw outliers like `+0.5996` are clipped to `<= 0.15`, and (3) an observed synergy edge with exact lift `0.0` exports `source == "observed"` and `observed_lift == 0.0` (not overwritten by `(j, i)` or `"model_predicted"`).
- **Acceptance Criteria**:
  1. Cross-validation metrics (`val_rmse`, `val_mae`, `baseline_rmse`, `sign_accuracy`) in `data/analytics/model_metrics.json` are computed strictly against raw held-out observed edges with zero leakage from mirrored directions or `hero_relations` priors.
  2. No row in `counter_matrix_base` or `synergy_matrix_base` has `|observed_lift| > 0.15` or `|counter_score| > 0.15` / `|synergy_score| > 0.15`.
  3. Exact `0.0` observed synergy lift is preserved with `source == "observed"`.
- **QA Gate Verification**:
  - Run `pytest -v tests/test_analytics.py` and `mlbb-ds analyze`.
  - Inspect `data/analytics/model_metrics.json` and check min/max bounds of `counter_matrix_base.parquet` and `synergy_matrix_base.parquet`.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F2-S3: 5v5 Draft Engine Composition Rules & Flex-Lane Slot Overrides
- **Story**: As an MLBB Domain Expert & Data Science Developer, I want `DraftEngine._composition_score` and `DraftEngine.predict_draft` (`src/mlbb_ds/analytics/draft_engine.py`) to penalize double-jungle, double-mid, and mono-damage-type drafts while accepting optional `ally_lanes` / `enemy_lanes` slot overrides (`primary_lane` fallback), so that 5v5 draft win probabilities align with real MLBB team-comp fundamentals and flex picks do not trigger false duplicate-lane penalties.
- **Owner**: `data-science-developer`
- **Reviewers**: `domain-expert`, `technical-architect`, `quality-assurance`
- **Status**: `Done` *(Batch 1 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: None
- **Tasks**:
  - `F2-S3-T1`: Confirm exact penalty rules, role + `speciality` damage classification (physical-leaning `Marksman`/`Assassin`/`Fighter` vs magic-leaning `Mage`/`Magic Damage` vs `Mixed Damage` vs tank/support utility), and `ally_lanes` / `enemy_lanes` slot-override fallback (`primary_lane`) semantics with `domain-expert` and `technical-architect`.
  - `F2-S3-T2`: Update `DraftEngine._composition_score`, `DraftEngine.predict_draft`, and `DraftEngine.recommend_picks` in `src/mlbb_ds/analytics/draft_engine.py` to accept optional `ally_lanes: Sequence[str] | None = None` and `enemy_lanes: Sequence[str] | None = None` (falling back per hero to `hero.primary_lane` when omitted or unassigned), and penalize `lane == "jungle"` (`cnt > 1`), `lane == "mid"` (`cnt > 1`), and missing magic or physical damage threat when `len(ids) >= 4` (while preserving existing `gold` duplicate, no `tank+support`, and `has_cc == 0` checks).
  - `F2-S3-T3`: Add unit tests in `tests/test_analytics.py` proving: (1) double-jungle, double-mid, and mono-damage teams receive strictly lower `comp_edge` and `ally_win_prob` than balanced 5-lane mixed-damage teams, and (2) passing explicit `ally_lanes`/`enemy_lanes` overrides evaluates flex picks against assigned draft slots without false `Double Lane` penalties while defaulting identically to `primary_lane` when omitted.
- **Acceptance Criteria**:
  1. Double-gold (`cnt > 1`), double-jungle (`cnt > 1`), and double-mid (`cnt > 1`) compositions each incur explicit negative `comp_edge` penalties.
  2. Teams of 4+ heroes lacking any magic damage source or lacking any physical damage source incur an explicit damage-imbalance penalty.
  3. `DraftEngine.predict_draft` accepts optional `ally_lanes` / `enemy_lanes` overrides (falling back to each hero's `primary_lane` when omitted/unassigned), producing identical results to `primary_lane` when omitted and preventing false duplicate-lane penalties on valid flex picks.
  4. `mlbb-ds recommend` and `mlbb-ds draft-eval` execute cleanly and reflect updated composition scores.
- **QA Gate Verification**:
  - Run `pytest -v tests/test_analytics.py` and run `mlbb-ds draft-eval` on balanced vs double-jungle/all-physical test drafts.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

---

### Feature F3: Compact Web Data Contract & Asset Manifest Alignment

**Goal**: Produce lightweight, deterministic static JSON bundles (`data/web/*.min.json`) under `< 200 KB` gzipped initial boot (including observed-edge provenance bitsets) and align image-extension contracts (`<kind>.<ext>`) across Python, docs, and frontend.

#### Story F3-S1: Implement `web_export.py` & `mlbb-ds export-web` CLI Command
- **Story**: As a Data Science Developer & Front-End Developer, I want a deterministic `mlbb-ds export-web` command generating `data/web/*.min.json` (including `counter_observed_bits` & `synergy_observed_bits` provenance bitsets, compact columnar `tier_lists`, and diff-only columnar `slice_overrides`), so that the GitHub Pages SPA loads all metadata, heroes, tier lists, quantized `N × N` matrices, provenance flags, and lazy hero details within `< 200 KB` gzipped boot without runtime Parquet/CSV parsing.
- **Owner**: `data-science-developer`
- **Reviewers**: `technical-architect`, `frontend-developer`, `ui-ux-designer`, `quality-assurance`
- **Status**: `Done` *(Batch 2 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F2-S1`, `F2-S2`, `F2-S3`, `F3-S2`
- **Tasks**:
  - `F3-S1-T1`: Add `web_dir` property (`self.root / "data" / "web"`) and include it in `ensure_base_dirs()` in `src/mlbb_ds/config.py`.
  - `F3-S1-T2`: Create `src/mlbb_ds/analytics/web_export.py` (`export_web_bundle(paths: ProjectPaths) -> WebExportReport`) generating minified deterministic JSONs:
    - `data/web/manifest.min.json` (`< 5 KB`): `generated_at_utc`, `last_updated_utc`, `season_start_time_ms`, `season_start_iso`, `ranks`, `rank_labels`, `timeframes`, `roles`, `lanes` (keyed by numeric CMS ID strings `"1"`–`"5"`), `hero_count`, `model_metrics`, `boot_gzip_bytes`, `files` (`{path, rows, bytes, gzip_bytes, sha256}`).
    - `data/web/heroes.min.json` (`< 75 KB` raw): keyed by `str(hero_id)` (ordered ascending), including `head_url` and slim `images` (`head`, `squarehead?`, `head_big?`, `portrait?`; omitting `smallmap`/`squarehead_big`), embedding exact verified `local_path` from `hero_images` where `exists_locally == True` and disk file exists (UI falls back to `head` or `head_url`).
    - `data/web/tier_lists.min.json` (`< 180 KB` raw / `~45–50 KiB gz`): compact columnar integer-scaled `slices`-only schema (`rate_scale: 10000`, `pick_scale: 100000`, `score_scale: 100`) for `slices["<rank>:<days>"]` (`{hero_id[], win_rate_i[], pick_rate_i[], ban_rate_i[], smoothed_wr_i[], meta_score_i[], tier[]}`, sorted so `meta_rank = idx + 1`; UI derives `contest_rate = clip(pick_rate * 10 + ban_rate, 0, 1)` and Match Presence `pick_rate * 10` while keeping raw `pick_rate` normalized share `sum ≈ 1.0`), omitting pre-exploded lane/role tables (saving `~30 KB gz` so even 6-slice `hero_matchups` stays `< 200 KB gz`; `web/` computes lane/role tiers client-side in `< 0.5 ms` via `tier_list.py` `_score_group` parity).
    - `data/web/matrices.min.json` (`< 350 KB` raw): `hero_ids` (`N = 133`), `scale: 10000`, Int16 flat row-major `counter_base` & `synergy_base` arrays (`N * N`), **base64-encoded `counter_observed_bits` & `synergy_observed_bits` bitsets** (`ceil(N² / 8) = 2,212` bytes raw / `~1.5 KB` gz each, row-major `idx = a_idx * N + b_idx`, LSB-first bit `idx & 7` in byte `idx >> 3` = `1` iff `source == "observed"`), plus diff-only columnar `slice_overrides` keyed by `"<rank_tier>:<days_window>"` (`{counter: {ia, ib, delta}, synergy: {ia, ib, delta}}` where `delta = round((val - base_val) * scale)`).
    - `data/web/hero_details.min.json` (`< 550 KB` raw): lazy-loaded per-hero `story`, `skills`, `relations`, and `combos`.
  - `F3-S1-T3`: Add `mlbb-ds export-web` command in `src/mlbb_ds/cli.py` and wire `--export-web/--no-export-web` in `mlbb-ds analyze`; add unit tests in `tests/test_web_export.py` verifying schema parity, Int16 quantization precision (`<= 1e-4`), `counter_observed_bits` / `synergy_observed_bits` base64 bitset encoding/decoding parity against `source == "observed"`, diff-delta `slice_overrides` parity, gzipped boot bundle `< 200 KB` (`< 204,800 B`), and zero missing `assets/heroes/` paths.
- **Acceptance Criteria**:
  1. `mlbb-ds export-web` generates all 5 `data/web/*.min.json` files atomically and deterministically.
  2. Combined gzipped size of `manifest.min.json`, `heroes.min.json`, `tier_lists.min.json`, and `matrices.min.json` (including both base64 bitsets) is `< 200 KiB` (`< 204,800 B`; `~168–195 KB gz` across 1-slice to 6-slice `hero_matchups`).
  3. Dequantized Int16 matrix values (`val / 10000`) match `counter_matrix_base` / `synergy_matrix_base` within `±0.0001`.
  4. Decoding `counter_observed_bits` and `synergy_observed_bits` (`(bytes[idx >> 3] >> (idx & 7)) & 1`) matches `source == "observed"` for 100% of `(a_idx, b_idx)` pairs in `counter_matrix_base` and `synergy_matrix_base`.
  5. Every `assets/heroes/...` path in `heroes.min.json` exists on disk.
- **QA Gate Verification**:
  - Run `pytest -v tests/test_web_export.py` and `mlbb-ds export-web`.
  - Measure raw and gzipped byte sizes of all 5 `data/web/*.min.json` files, verify bitset round-trip parity, and verify 0 broken image paths.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F3-S2: Align Image Extension Contract & Sync Documentation
- **Story**: As a Data Engineer & Front-End Developer, I want `data/README.md`, `README.md`, and `AGENTS.md` updated to document actual image extensions (`assets/heroes/<hero_id>/<kind>.<ext>`), `data/web/*.min.json` (including observed bitsets and Match Presence `pick_rate * 10` semantics), and `mlbb-ds export-web`, so that all documentation matches `DatasetBuilder._ingest_static_record` and the static web contract.
- **Owner**: `data-engineer`
- **Reviewers**: `technical-architect`, `frontend-developer`, `business-analyst`, `quality-assurance`
- **Status**: `Done` *(Batch 1 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: None (`export-web` doc section coordinates with `F3-S1`)
- **Tasks**:
  - `F3-S2-T1`: Update `data/README.md` (`hero_images` row, line 26) from `assets/heroes/<hero_id>/<kind>.png` to `assets/heroes/<hero_id>/<kind>.<ext>`, document `pick_rate` share vs Match Presence (`pick_rate * 10`) / `contest_rate`, and document `data/web/*.min.json` consumer files (marked `Planned — F3-S1 / Batch 2` until `F3-S1` ships).
  - `F3-S2-T2`: Update `AGENTS.md` and `README.md` to document `mlbb-ds export-web` (`Planned — F3-S1 / Batch 2`), `data/web/*.min.json`, and `<kind>.<ext>` image paths.
  - `F3-S2-T3`: Verify `hero_images.csv` (and `heroes.min.json` once `F3-S1` ships) only emit `assets/heroes/<hero_id>/<kind>.<ext>` paths matching files present on disk (`.png`, `.jpg`, `.webp`).
- **Acceptance Criteria**:
  1. `data/README.md`, `AGENTS.md`, and `README.md` contain zero inaccurate hardcoded `<kind>.png` / `{asset_kind}.png` references for `hero_images` or Phase 3 assets.
  2. `mlbb-ds export-web` and `data/web/*.min.json` schemas (including `counter_observed_bits` / `synergy_observed_bits`) are accurately documented in `README.md`, `data/README.md`, and `AGENTS.md`.
- **QA Gate Verification**:
  - Search docs for `<kind>.png` and `{asset_kind}.png` (`rg` check returns 0 stale matches) and cross-check documented CLI commands and JSON filenames against `src/mlbb_ds/cli.py` and `data/web/`.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

---

### Feature F4: GitHub Pages Interactive Web App (`web/`)

**Goal**: Deliver a mobile-first, accessible, zero-backend static SPA in `web/` built on the approved UI stack (**React + Vite + TS + Tailwind CSS + Radix UI (Dialog, Tabs, Popover, Tooltip) + TanStack Table + Lucide React + native `<select>`/`<button>`** — zero hand-rolled fragile popups or custom dropdowns), designed by `ui-ux-designer` + `domain-expert` (`UX_DESIGN.md`), featuring Meta Tier List, 5v5 Draft Room & Counter/Ban Advisor, Hero & Matchup Explorer, and Data/Model Freshness views.

#### Story F4-S0: UI/UX Specification, Design System & Architect Feasibility Review (`UX_DESIGN.md`)
- **Story**: As a UI/UX Designer & Domain Expert, I want a complete mobile-first, WCAG AA accessible UI/UX specification (`.agents/team/UX_DESIGN.md`) reviewed and approved for feasibility by the Technical Architect before Front-End implementation, so that all 4 SPA tabs deliver `<= 2`-tap ranked draft speed within the `< 200 KB` gzipped static boot budget.
- **Owner**: `ui-ux-designer`
- **Reviewers**: `domain-expert`, `technical-architect`, `business-analyst`, `quality-assurance`
- **Status**: `Done` *(authored by `ui-ux-designer` + `domain-expert`; feasibility-approved by `technical-architect` on `2026-11-28`; synced to `BACKLOG.md` by `business-analyst`; Batch 5 `F5-S1-T5` UX & `F5-S2` QA verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: None
- **Tasks**:
  - `F4-S0-T1`: Co-design primary player journeys (`<= 2`-tap live draft, meta climb, hero study), screen-by-screen wireframes (`#/tier-list`, `#/draft`, `#/heroes`, `#/status`), dark MOBA color tokens (`WCAG AA`), `>= 44px` touch targets, and `Official GMS` vs `Kit Model Est.` provenance badges with `domain-expert` in `.agents/team/UX_DESIGN.md`.
  - `F4-S0-T2`: Specify loading skeletons, empty/retry states, mixed-extension `getHeroImage` + circular SVG monogram fallback, CDN + 5 inline `<svg>` lane icon fallbacks, and lazy `hero_details.min.json` deferral rules.
  - `F4-S0-T3`: Complete Technical Architect feasibility review (`UX_DESIGN.md` §5) aligning `ARCHITECTURE.md` §5 (`counter_observed_bits`/`synergy_observed_bits`, Match Presence `pick_rate * 10`, `ally_lanes`/`enemy_lanes` parity, rank-aware `6`/`10` bans, `combos.length > 0`) and sync `BACKLOG.md` AC.
- **Acceptance Criteria**:
  1. `.agents/team/UX_DESIGN.md` defines wireframes, navigation, design tokens (`WCAG AA`), keyboard/screen-reader accessibility (`aria-live`, focus rings, `Escape` handling), and fallback states for all 4 routes.
  2. Technical Architect feasibility sign-off (`APPROVED WITH CONTRACT UPDATES`) is recorded in `UX_DESIGN.md` §5 with all contract clarifications synced into `ARCHITECTURE.md` and `BACKLOG.md`.
- **QA Gate Verification**:
  - Cross-check `.agents/team/UX_DESIGN.md`, `.agents/team/ARCHITECTURE.md`, and `.agents/team/BACKLOG.md` for zero schema, route, or workflow contradictions.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F4-S1: React + Vite + TS + Tailwind + Radix SPA Scaffold, Static Staging & Hash Routing
- **Story**: As a Front-End Developer, I want a **mobile-first (`360px`–`390px` primary, desktop progressive enhancement)** **React + Vite + TS + Tailwind CSS + Radix UI (`Dialog`, `Tabs`, `Popover`, `Tooltip`) + TanStack Table + Lucide React + native `<select>`/`<button>`** SPA in `web/` configured with `base: "./"`, hash routing (`#/tier-list`, `#/draft`, `#/heroes`, `#/status`), `UX_DESIGN.md` dark MOBA theme/accessibility primitives, and a pre-build staging script for `data/web/` and `assets/heroes/`, so that the app uses zero hand-rolled fragile popups or custom dropdowns and works seamlessly on both mobile viewports and GitHub Pages subpaths.
- **Owner**: `frontend-developer`
- **Reviewers**: `ui-ux-designer`, `technical-architect`, `domain-expert`, `quality-assurance`
- **Status**: `Done` *(Batch 3 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F3-S1`, `F4-S0` (can scaffold early against `ARCHITECTURE.md` Section 5.1 & `UX_DESIGN.md`)
- **Tasks**:
  - `F4-S1-T1`: Create `web/package.json` (**React, Vite, TypeScript, Tailwind CSS, `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-popover`, `@radix-ui/react-tooltip`, `@tanstack/react-table`, `lucide-react`**, Vitest), `web/tsconfig.json`, `web/vite.config.ts` (`base: "./"`), and `web/scripts/sync-static.mjs` copying `../data/web/*.min.json` and `../assets/heroes/` into `web/public/` (with `.gitignore` entries for `web/node_modules/`, `web/dist/`, and staged `web/public/data/` / `web/public/assets/`).
  - `F4-S1-T2`: Implement `web/src/data/types.ts` and `web/src/data/loader.ts` to eagerly fetch `./data/web/manifest.min.json`, `heroes.min.json` (with `head_url` and slim `images`), `tier_lists.min.json` (decoding compact columnar integer-scaled `slices`-only schema with `rate_scale: 10000`, `pick_scale: 100000`, `score_scale: 100`, deriving `meta_rank = idx + 1` and `contest_rate = clip(pick_rate * 10 + ban_rate, 0, 1)`, and computing lane/role-normalized tiers client-side in `< 0.5 ms` from `slices` + `heroes` via exact `tier_list.py` `_score_group` parity), and `matrices.min.json` (including Int16 dequantization, diff-delta `slice_overrides` `{ia, ib, delta}`, and `counter_observed_bits` / `synergy_observed_bits` bitset decoding), and lazily cache `hero_details.min.json`, plus `getHeroImage(hero, kind = "squarehead")` (`squarehead` → `head` → `head_url` → SVG circular monogram fallback) and boot skeleton/retry states.
  - `F4-S1-T3`: Configure Tailwind CSS tokens (`UX_DESIGN.md` §4 dark esports slate `WCAG AA`), `overflow-x: hidden` (`scrollWidth <= clientWidth` at `360×800` & `390×844`), `>= 44×44px` touch targets, `:focus-visible` outlines, shared **Radix UI (`Tooltip`, `Popover`) + Lucide React + native `<select>`/`<button>`** primitives, single-row `52px` sticky Context Bar at `360px` (`DraftLab`, `max-w-[116px]` Rank `<select>` with short labels `< 480px`, compact Timeframe `<select>`, compact Freshness pill, `min-h-[44px]`), desktop top nav + sticky mobile bottom nav (`pb-[calc(72px+env(safe-area-inset-bottom))]` on `<main>` for `< 768px`), `localStorage` rank/timeframe persistence (`try/catch`), and hash router supporting `#/tier-list`, `#/draft`, `#/heroes`, and `#/status` (defaulting to `#/tier-list`).
- **Acceptance Criteria**:
  1. `web/package.json` uses the approved UI stack (`React + Vite + TS + Tailwind CSS + Radix UI (Dialog, Tabs, Popover, Tooltip) + TanStack Table + Lucide React`) with zero hand-rolled fragile popups or custom dropdowns, and `npm run typecheck && npm run build` in `web/` exits 0 emitting `web/dist/` with relative `./` asset URLs and staged `data/web/` + `assets/heroes/`.
  2. Navigating between `#/tier-list`, `#/draft`, `#/heroes`, and `#/status` works under both `/` and a nested subpath (e.g., `/MrOffscreenMVP/`) with zero 404s or console errors, zero horizontal overflow (`scrollWidth <= clientWidth`) at `360×800` and `390×844`, single-row `52px` Context Bar at `360px`, and `<main>` bottom-nav clearance.
  3. Dense thumbnail calls use `getHeroImage(hero, "squarehead")` (`squarehead` → `head` → `head_url` → SVG circular monogram) without layout shift (`aspect-ratio: 1 / 1`).
- **QA Gate Verification**:
  - Run `npm run typecheck && npm run build` in `web/` and verify `web/dist/index.html` uses `./` relative asset paths.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F4-S2: Tab 1 — Meta Tier List & Rank-Delta Dashboard (`#/tier-list`)
- **Story**: As an MLBB Player, I want a mobile-first (`360px`–`390px`) Meta Tier List dashboard built with **TanStack Table, Tailwind CSS, Radix UI (`Tabs`, `Popover`, `Tooltip`), Lucide React, and native `<select>`/`<button>`** defaulting to `glory` 7-day data with non-sticky split filters, CDN/SVG lane chips, role filters, hero search, Match Presence (`pick_rate * 10`) & sortable stats, 2-row mobile cards, quick `[+ Draft]` actions, and a Rank Delta comparison toggle, so that I can quickly identify top meta heroes and rank-specific risers/fallers on my phone or desktop.
- **Owner**: `frontend-developer`
- **Reviewers**: `ui-ux-designer`, `domain-expert`, `business-analyst`, `quality-assurance`
- **Status**: `Done` *(Batch 3 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F4-S0`, `F4-S1`, `F3-S1`
- **Tasks**:
  - `F4-S2-T1`: Build persistent rank native `<select>` (`all`, `epic`, `legend`, `mythic`, `honor`, `glory`; default `glory`), timeframe native `<select>` (`1`, `3`, `7`, `15`, `30`; default `7`), and **non-sticky** Tier List filter controls (only `52px` Context Bar stays sticky) split cleanly on `< 640px`: Row 1 `[Search flex-1]` + `[Δ vs: Off v]`, Row 2 2-col `[Role v]` + `[Sort v]`, Row 3 horizontal-scroll **Radix `Tabs` / native `<button>`** lane chips (`overflow-x-auto flex-nowrap`: `All`, `exp`, `mid`, `roam`, `jungle`, `gold` — computing lane-normalized & role-normalized tiers client-side in `< 0.5 ms` from `tier_lists.slices` + `heroes` via exact `tier_list.py` `_score_group` parity, and mapping lane slug ↔ numeric CMS ID `"1"`–`"5"` to render `manifest.lanes[cmsId].icon` CDN URLs with 5 crisp inline `<svg>` fallbacks), plus zero-match empty state with `Reset Filters` `<button>`.
  - `F4-S2-T2`: Render **TanStack Table** sortable desktop table (`>= 768px`) & responsive 2-row mobile cards (`< 768px`, `>= 44×44px` touch targets): **Row 1** = `[40px squarehead→head] [Tier pill] [min-w-0 truncate Name / Role·Lane] [Score + Δ] [+Draft 44×44px]`; **Row 2** = `grid-cols-4 gap-1.5` (`WR%`, **Match Presence `Pres%`** = `pick_rate * 10` with raw `Share` in Radix `Tooltip`/`Popover`, `Ban%`, `Cst%` = `clip(pick_rate * 10 + ban_rate, 0, 1)`), ensuring long names (`"Popol and Kupa"`) truncate cleanly with zero overflow at `360×800`.
  - `F4-S2-T3`: Implement **Rank Delta** comparison toggle (native `<select>` + `<button>`, e.g., `glory` vs `epic` or `7d` vs `30d`) displaying `Δ meta_score` and `Δ win_rate` badges.
- **Acceptance Criteria**:
  1. Initial load defaults to `rank_tier = "glory"` and `days_window = 7`, using **TanStack Table**, **Radix UI (`Tabs`, `Popover`, `Tooltip`)**, **Lucide React**, and native `<select>`/`<button>` controls (zero custom dropdowns).
  2. On `360×800` and `390×844`, only the `52px` Context Bar stays sticky (`4–5` cards visible above the fold), `< 640px` filters split cleanly with horizontal-scroll lane chips, and 2-row cards (`grid-cols-4` stats + `squarehead`→`head`) render with `scrollWidth <= clientWidth` and zero truncated/wrapped overflow even for `"Popol and Kupa"`.
  3. Lane/role tier views match `tier_list.py` `_score_group` parity client-side in `< 0.5 ms` from `slices` + `heroes`; lane chips map lane slug (`exp`/`mid`/`roam`/`jungle`/`gold`) ↔ numeric CMS ID (`"1"`–`"5"`) to render `manifest.lanes[cmsId].icon` CDN images (falling back cleanly to 5 bundled inline `<svg>` lane icons when offline/blocked); UI displays **Match Presence** (`pick_rate * 10`) alongside `ban_rate` and `contest_rate` accurately.
- **QA Gate Verification**:
  - Inspect rendered `#/tier-list` in browser (`360×800`, `390×844`, and `1280×800`, including simulated offline lane CDN fallback), verify all hero icons load (`naturalWidth > 0`), and cross-check top 5 `glory` 7d heroes and Match Presence (`pick_rate * 10`) values against `data/analytics/tier_lists.csv`.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F4-S3: Tab 2 — Interactive 5v5 Draft Room, Win Prob Gauge & Ban/Counter Advisor (`#/draft`)
- **Story**: As an MLBB Player, I want a mobile-first (`360px`–`390px`) interactive 5v5 Draft Room powered by **React, Tailwind CSS, Radix UI (`Dialog`, `Tabs`, `Popover`, `Tooltip`), Lucide React, and native `<select>`/`<button>`** with 10 flex-capable lane slots, stacked rank-aware 6/10 ban slots, `localStorage` draft persistence, a live Win Probability Gauge with decomposed advantage edges, a Lane-Filtered Counter-Pick Recommender, and a client-side Ban Priority Advisor with `Official GMS` vs `Kit Model Est.` provenance badges, so that I can simulate drafts and pick/ban optimally during ranked matches.
- **Owner**: `frontend-developer`
- **Reviewers**: `ui-ux-designer`, `data-science-developer`, `domain-expert`, `technical-architect`, `quality-assurance`
- **Status**: `Done` *(Batch 4 verified and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F4-S0`, `F4-S1`, `F2-S3`, `F3-S1`
- **Tasks**:
  - `F4-S3-T1`: Implement `web/src/engine/draftEngine.ts` mirroring Python `DraftEngine.predict_draft`, `_composition_score`, and `recommend_picks` — including optional `allyLanes` / `enemyLanes` slot overrides (`primary_lane` fallback when omitted/unassigned), log-odds `meta_edge`, `counter_edge`, `synergy_edge`, `comp_edge`, and diff-delta `slice_overrides` — plus `O(133)` client-side **Ban Priority Advisor** (`recommendBans`) combining active `contest_rate`, `meta_score`, positive counter lift vs locked allies, and open enemy lane relevance; add Vitest unit tests comparing outputs against golden Python `DraftEngine` test vectors (including flex-lane overrides).
  - `F4-S3-T2`: Build compact Draft header (`DRAFT` + `[6 | 8 | 10]` + `44×44px` `[⇄]`/`[↺]`), **stacked 2-row Ban Tray on `< 640px`** (`BLUE BANS` / `RED BANS` with `>= 44×44px` hitboxes, side-by-side on `>= 640px`, auto-defaulting `6` bans for `epic`, `8` bans for `legend`, and `10` bans for `mythic`/`honor`/`glory`/`all`), 10-slot 5v5 lane board (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`; on `< 640px` each filled slot is a single `min-h-[48px]` `<button>` opening a 2-action Radix `Popover` `Replace Hero` / `Clear Slot`, on `>= 640px` inline `[Change]`/`[×]`), **Radix `Dialog`** Hero Picker (keyboard-safe top-anchored `visualViewport`-aware `max-h-[92dvh]` sheet on mobile with `[Search] [Role <select>]` + lane chips, centered `560px` modal on desktop; native focus trap, `Escape` closes and restores focus), and `localStorage` persistence (`try/catch`) for active draft (`allyIds`, `enemyIds`, `allyLanes`, `enemyLanes`, `bans`, `banLimit`). *(Batch 3 hardening carry-over from `persistence.ts`: also validate `loadContextState()` against `manifest.ranks`/`manifest.timeframes` + positive-integer `days`, deduplicate & cap `bans` to `banLimit` and deduplicate slot IDs in `loadDraftState()`, and honor non-null `fallback` in `normalizeSlotArray`.)*
  - `F4-S3-T3`: Build Win Probability Gauge (`aria-live="polite"`) + `grid-cols-2 sm:grid-cols-4` Edge Breakdown pills (`meta_edge`, `counter_edge`, `synergy_edge`, `comp_edge` with **Radix `Tooltip`/`Popover`** explanations) + composition alerts (double gold/jungle/mid evaluated on slot lanes, no tank/support, no CC, heavy physical/magic skew), plus **Radix `Tabs`** switching 2-line **Counter-Picks** & **Ban Threats** advisor cards (`Official GMS` vs `Kit Model Est.` badges and 1-tap `44×44px` `[+]` / `[Ban]` insertion).
- **Acceptance Criteria**:
  1. TypeScript `predictDraft` (including `allyLanes` / `enemyLanes` flex-slot overrides and `primary_lane` fallback) matches unquantized Python Parquet `DraftEngine.predict_draft` win probabilities within `±0.0005` (`5e-4`, accounting for `scale=10000` `±5e-5` rounding across 35 matrix lookups) and matches quantized `data/web/` inputs exactly, while avoiding false `Double Lane` penalties on valid flex picks.
  2. On `360×800` & `390×844`, the Draft Room renders with zero horizontal overflow, stacked 2-row `44×44px` Ban Tray (`6`/`8`/`10` rank-aware), `grid-cols-2 sm:grid-cols-4` Edge pills, single `min-h-[48px]` slot button → Radix `Popover` (`Replace Hero` / `Clear Slot`) with zero overlapping bounding rects, top-anchored `visualViewport`-aware Radix `Dialog` Hero Picker sheet, and `localStorage` draft preservation across reloads.
  3. Both **Counter-Picks** and client-side **Ban Priority Advisor** (**Radix `Tabs`**) update dynamically in 2-line mobile cards with `Official GMS` vs `Kit Model Est.` badges, and 1-tap insertion recalculates Win Probability immediately.
- **QA Gate Verification**:
  - Run `npm test` in `web/` verifying Python ↔ TS `DraftEngine` parity tests (`±0.0005` vs unquantized Parquet / exact on quantized inputs, including flex `allyLanes`/`enemyLanes` vectors) and Ban Advisor tests pass.
  - Manually/Playwright test 5v5 flex-lane draft, stacked `6`/`10` ban switching, slot `Popover`, `max-h-[85dvh]` Radix Dialog hero picker, `localStorage` reload persistence, provenance badges, and Ban Advisor at `360×800`, `390×844`, and `1280×800`.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F4-S4: Tab 3 — Hero & Matchup Explorer (`#/heroes`) & Tab 4 — Data/Model Freshness (`#/status`)
- **Story**: As an MLBB Player or Maintainer, I want a mobile-first (`360px`–`390px`) Hero & Matchup Explorer and Data/Model Freshness dashboard built with **React, Tailwind CSS, Radix UI (`Tabs`, `Tooltip`, `Popover`), Lucide React, and native `<select>`/`<button>`** displaying `squarehead`→`head` grid thumbnails, Match Presence (`pick_rate * 10`), lazy-loaded hero kits, conditional combos (`combos.length > 0`), relations, top-10 counters/synergies tagged `Official GMS` vs `Kit Model Est.`, season clock, update timestamps, CV metrics, and responsive Bundle Integrity cards, so that I can inspect hero details and verify pipeline/model trustworthiness.
- **Owner**: `frontend-developer`
- **Reviewers**: `ui-ux-designer`, `domain-expert`, `data-science-developer`, `quality-assurance`
- **Status**: `Done` *(Batch 5 verified in `HeroesView.tsx`, `StatusView.tsx`, `ProvenanceBadge.tsx`, Vitest suites, & headless Chromium Playwright and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F4-S0`, `F4-S1`, `F3-S1`
- **Tasks**:
  - `F4-S4-T1`: Build Tab 3 (`#/heroes`) with horizontal-scroll (`overflow-x-auto flex-nowrap`) or `<select>` Role/Lane filters on `< 640px` and a 4-col mobile (`7–8`-col desktop) 133-hero grid using `getHeroImage(hero, "squarehead")` (`squarehead` → `head` → `head_url` → SVG monogram); selecting a hero opens a `h-[100dvh]`/`max-h-[92dvh]` mobile detail sheet (or desktop split pane) with `head`/`portrait` header, `grid-cols-2 sm:grid-cols-4` Kit Ratings, wrapping Skill **Radix `Tabs`**, **Match Presence (`Pres%`)** = `pick_rate * 10`, `[+ Add to Draft]` `<button>`, and 2-line Top 10 **Counters** / **Countered By** / **Best Synergies** rows (`Official GMS` vs `Kit Model Est.`) while lazy-loading `hero_details.min.json` (skeleton shimmer + retry banner; `Skill Combos` rendered **only** when `details.combos && details.combos.length > 0`).
  - `F4-S4-T2`: Build Tab 4 (`#/status`) with Tailwind cards, `grid-cols-1 sm:grid-cols-2` Bundle Integrity cards (`manifest`, `heroes`, `tier_lists`, `matrices`, `hero_details`), **Radix `Tooltip`/`Popover`** metric definitions, and `Lucide React` status icons rendering `manifest.min.json` (`season_start_iso`, `last_updated_utc`, `generated_at_utc`, `hero_count`, bundle file sizes/hashes), `model_metrics` (`val_rmse`, `baseline_rmse`, `val_mae`, `sign_accuracy`, `observed_edges` with plain-language CV explanation), refresh cadence summary, and configurable GitHub Actions manual refresh link (`weekly_refresh.yml`).
- **Acceptance Criteria**:
  1. `hero_details.min.json` is NOT fetched during initial `#/tier-list` boot; it is fetched once on first Hero Explorer detail view and cached in memory (with skeleton/retry state if slow or failed).
  2. All 133 heroes render in the 4-col mobile / 7–8-col desktop Explorer grid using `squarehead`→`head` thumbnails (or SVG monogram fallback), opening `100dvh`/`92dvh` mobile detail sheets with `grid-cols-2 sm:grid-cols-4` Kit Ratings, wrapping Skill Tabs, 2-line Matchup rows (`Official GMS` vs `Kit Model Est.`), Match Presence (`pick_rate * 10`), and conditional `Skill Combos` (`combos.length > 0`).
  3. `#/status` displays live `season_start_iso`, `last_updated_utc`, `model_metrics`, and `grid-cols-1 sm:grid-cols-2` Bundle Integrity cards matching `data/web/manifest.min.json` with zero horizontal overflow at `360×800` & `390×844`.
- **QA Gate Verification**:
  - Inspect Network tab in headless browser/DevTools confirming `hero_details.min.json` loads lazily only when opening a hero detail view.
  - Verify `squarehead`→`head` asset loading, Match Presence (`pick_rate * 10`), `Official GMS` / `Kit Model Est.` badges against `matrices.min.json` bitsets, conditional combo omission/rendering, `100dvh`/`92dvh` detail sheets, and `#/status` values at `360×800`, `390×844`, and `1280×800`.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

---

### Feature F5: CI/CD Pages Deployment & Independent QA Release Gate

**Goal**: Automate continuous integration and GitHub Pages deployment (including bot-commit push chaining), complete pre-gate UI/UX & accessibility sign-off, and enforce the independent QA release gate prior to pushing.

#### Story F5-S1: GitHub Pages Build/Deploy Workflow, CI Integration & Pre-QA UX Sign-Off
- **Story**: As a Data Engineer, Front-End Developer & UI/UX Designer, I want `.github/workflows/deploy_pages.yml` (supporting `push`, `workflow_dispatch`, and `workflow_call` triggers), `.github/workflows/ci.yml` updated with Node 20 checks, and a completed mobile-first (`360×800` & `390×844`) + desktop (`1280×800`) UI/UX & accessibility sign-off on `web/dist/`, so that PRs verify both Python and TypeScript builds, every data refresh deploys to GitHub Pages, and UX/a11y quality is verified before entering the QA release gate.
- **Owner**: `data-engineer` + `frontend-developer` (+ `ui-ux-designer` pre-gate sign-off)
- **Reviewers**: `technical-architect`, `ui-ux-designer`, `domain-expert`, `quality-assurance`
- **Status**: `Done` *(Batch 5 verified: `deploy_pages.yml`, `workflow_call` chaining, `ci.yml` Node 20 checks, `tests/test_workflows.py`, doc sync, `F5-S1-T5` UX sign-off, and `F5-S2` QA Gate `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F1-S3`, `F4-S1`, `F4-S2`, `F4-S3`, `F4-S4`
- **Tasks**:
  - `F5-S1-T1`: Create `.github/workflows/deploy_pages.yml` triggered on `push` to `main` (paths: `web/**`, `data/web/**`, `assets/heroes/**`, `.github/workflows/deploy_pages.yml`), `workflow_dispatch`, and `workflow_call`; set `concurrency: { group: pages, cancel-in-progress: false }` and `permissions: { pages: write, id-token: write, contents: read }`; stage `data/web/` + `assets/heroes/`, run `npm ci && npm run build` in `web/`, upload `web/dist` via `actions/upload-pages-artifact@v3`, and deploy via `actions/deploy-pages@v4`.
  - `F5-S1-T2`: Update `weekly_refresh.yml`, `sync_images.yml`, and `seasonal_static_sync.yml` to call `deploy_pages.yml` (`uses: ./.github/workflows/deploy_pages.yml` in a downstream job gated on `needs.refresh.outputs.data_changed == 'true'`) so `GITHUB_TOKEN` bot commits still trigger Pages deployment.
  - `F5-S1-T3`: Update `.github/workflows/ci.yml` to add a Node 20 job running `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` in `web/`.
  - `F5-S1-T4`: Update `README.md`, `data/README.md`, and `AGENTS.md` with `web/` local development/build instructions, `deploy_pages.yml` documentation, and updated `web/` repository map.
  - `F5-S1-T5`: `ui-ux-designer` performs pre-QA mobile-first (`360×800` & `390×844` primary) + desktop (`1280×800` bonus) UX/accessibility sign-off on rendered `web/dist/` (verifying `UX_DESIGN.md` tokens, `WCAG AA` contrast, `>= 44×44px` touch targets, zero horizontal overflow, `dvh` sheets, stacked 2-row Ban Tray, `localStorage` draft persistence, keyboard/`Escape`/`aria-live` navigation, loading/empty/retry states, SVG lane & monogram fallbacks, and `<= 2`-tap draft flows with `domain-expert` spot-check) prior to handing off to `F5-S2`.
- **Acceptance Criteria**:
  1. `deploy_pages.yml` and `ci.yml` parse as valid YAML and correctly specify `workflow_call` chaining, concurrency groups, and least-privilege permissions.
  2. Local execution of the exact CI steps (`ruff check src tests`, `pytest -v`, `npm ci && npm run typecheck && npm test && npm run build`) succeeds with exit code 0.
  3. `ui-ux-designer` records explicit mobile-first (`360×800` & `390×844`) + desktop (`1280×800`) UX/a11y sign-off on `web/dist/` prior to `F5-S2` QA gate verification.
- **QA Gate Verification**:
  - Parse all `.github/workflows/*.yml` files, inspect `workflow_call` wiring across `weekly_refresh.yml` / `sync_images.yml` / `seasonal_static_sync.yml`, run the full CI command sequence locally, and verify `ui-ux-designer` pre-gate sign-off.
  - **Documentation & Agent Context Continuity**: Confirm `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are updated so future sessions don't need to re-read the whole codebase.

#### Story F5-S2: Independent QA Release Gate & End-to-End Verification (`QA_GATE.md`)
- **Story**: As Quality Assurance, I want to independently verify all code, tests, CLI pipelines, web data bundles, rendered GitHub Pages SPA behavior & accessibility, workflows, and documentation, recording an explicit `APPROVED` or `BLOCKED` decision in `.agents/team/QA_GATE.md`, so that zero regressions or unverified claims are pushed to the repository.
- **Owner**: `quality-assurance`
- **Reviewers**: `technical-architect` (defect triage only; QA holds absolute push veto), `domain-expert` (meta plausibility), `ui-ux-designer` (a11y/UX confirmation)
- **Status**: `Done` *(5-layer independent QA + BA verification complete and `APPROVED` in `.agents/team/QA_GATE.md`)*
- **Dependencies**: `F1`, `F2`, `F3`, `F4`, `F5-S1`
- **Tasks**:
  - `F5-S2-T1`: Independently execute `ruff check src tests` and `pytest -v` and verify all existing + new F1/F2/F3 tests pass cleanly.
  - `F5-S2-T2`: Independently execute `mlbb-ds build && mlbb-ds analyze && mlbb-ds export-web` and verify `model_metrics.json`, `contest_rate` scaling, matrix bounds (`±0.15`), `data/web/*.min.json` gzipped boot budget (`< 200 KB`), `counter_observed_bits` / `synergy_observed_bits` parity, and 0 broken `assets/heroes/` paths.
  - `F5-S2-T3`: Independently run `npm run typecheck && npm test && npm run build` in `web/` (verifying `DraftEngine` parity within `±0.0005` vs unquantized Python Parquet / exact on quantized inputs), confirm `ui-ux-designer` pre-gate UX/a11y sign-off, serve `web/dist/` locally (including subpath routing), and verify via Playwright all 4 tabs at **mobile-first `360×800` & `390×844` (primary)** plus **`1280×800` (desktop bonus)** with 0 console errors, 0 HTTP 404s, `scrollWidth <= clientWidth`, zero bounding-rect overlap, `>= 44×44px` touch targets, `dvh` sheet sizing, `localStorage` draft persistence, lazy-only `hero_details.min.json`, and valid keyboard/ARIA/contrast behavior.
  - `F5-S2-T4`: Audit `.github/workflows/*.yml`, `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` (`CHARTER.md`, `ROLES.md`, `ARCHITECTURE.md`, `UX_DESIGN.md`, `BACKLOG.md` statuses); write complete verification log and `APPROVED` / `BLOCKED` gate verdict in `.agents/team/QA_GATE.md`.
- **Acceptance Criteria**:
  1. `.agents/team/QA_GATE.md` exists with timestamped command outputs, pass/fail checks for every item in `ARCHITECTURE.md` Section 6, and an explicit `APPROVED` verdict.
  2. All stories `F1-S1` through `F5-S2` (including `F4-S0`) are updated to `Approved` / `Done` in `.agents/team/BACKLOG.md`.
  3. **Documentation & Agent Context Continuity**: `README.md`, `data/README.md`, `AGENTS.md`, and `.agents/team/*.md` are confirmed accurate, concise, and synchronized so future sessions can act directly without re-reading the whole codebase.
- **QA Gate Verification**:
  - Self-enforcing release gate: `git push` is strictly blocked until `.agents/team/QA_GATE.md` records `APPROVED`.

---

## 4. Post-MVP / Extra Features Roadmap (`Deferred / Post-MVP`)

> **Status**: `Deferred / Post-MVP` — **Strictly out of scope for the active 5-Batch MVP (`F1`–`F5`: 5 Features, 15 Stories, 49 Tasks).** None of these items may block or delay Batch 1–5 delivery or `F5-S2` QA release sign-off.
>
> **Origin**: Domain Expert competitive benchmark across `Mobadraft`, `MLCounters`, `MLBBDex`, and `mlbb.io` evaluated against current `MrOffscreenMVP` data and static GitHub Pages architecture.

### Tier A — Pure Static / Existing Data (`Deferred / Post-MVP`)
*Achievable client-side in `web/` using existing `data/web/*.min.json` bundles and browser URL/`localStorage` state with zero backend or new scrapers:*
- **Shareable Draft Snapshot URLs** (`Deferred / Post-MVP`): Encode Blue/Red picks, flex-lane assignments, active bans, rank, and timeframe into compact `#/draft?...` hash query parameters for 1-click squad/coach sharing.
- **Personal Hero Pool Pinning (`localStorage`)** (`Deferred / Post-MVP`): Allow players to pin their comfort hero pool in `localStorage` and boost/filter comfort picks inside Tab 1 (`#/tier-list`) and Tab 2 (`#/draft`) Counter-Picks.
- **Plain-English "Why This Works" Matchup Explanations** (`Deferred / Post-MVP`): Combine `hero_relations` descriptions (`strong`/`weak`/`assist` in `data/processed/hero_relations.*` & `hero_details.min.json`) with `skill_tags` (`22` tags) to surface concise tactical reasons alongside numeric `counter_edge` / `synergy_edge` chips.
- **AI Mock Draft & Turn-Order Simulator + Grading** (`Deferred / Post-MVP`): Add ranked ban/pick turn order against a client-side `DraftEngine` bot opponent and output a post-draft grade (`S`–`D`) with missed counter/ban callouts.
- **Multi-Window Trend Sparklines (`1d` vs `7d` vs `30d`)** (`Deferred / Post-MVP`): Render compact inline SVG sparklines comparing `1d`, `7d`, and `30d` win-rate / Match Presence trajectories already present in `tier_lists.min.json`.

### Tier B — New Scrapers / Catalogs Needed (`Deferred / Post-MVP`)
*Require new Moonton endpoints, seasonal/historical archiving, or CMS localization collectors before UI work:*
- **Historical Weekly / Patch Meta Snapshots** (`Deferred / Post-MVP`): Archive weekly snapshots (instead of overwriting `data/raw/daily/latest/` only) to power patch-over-patch meta shift timelines.
- **Multi-Language Support (`EN` / `ID` / `TL` / `ES` / `PT`)** (`Deferred / Post-MVP`): Collect localized Moonton CMS language bundles (`cdnPrefixLang_*.json` + localized hero/skill strings) and add client-side i18n switching.
- **Hero Item / Emblem / Battle Spell Loadouts** (`Done — Promoted to Feature F7`, `2026-12-25`): Implemented via `mlbbcore.com` (`gms-site/builds.json`, 1 GET/week) mapped onto official Moonton + Fandom IDs with lazy `data/web/hero_builds.min.json` and `HeroBuildsSection.tsx` (`scan_local_recommendmasterplan()` remains active to detect if Moonton ever populates `recommendmasterplan`).

### Tier C — Out of Scope for Static GitHub Pages (`Deferred / Post-MVP`)
- **Personal MLBB ID + Server Match History / KDA Lookup** (`Out of Scope / Deferred / Post-MVP`): Moonton exposes no public, unauthenticated player match-history or KDA API; cannot be supported in a zero-backend static GitHub Pages app without violating official static data boundaries.


## Post-MVP Initiative — Organic Search Plan (`ORGANIC_SEARCH_PLAN.md`, `2026-12-25` Done & QA Approved)
- **Status**: `Done` — QA `APPROVED` in `.agents/team/QA_GATE.md`.
- **Delivered**:
  - Python export skill-token cleanup (`web_export.py::_format_skill_desc`, `test_web_export.py`).
  - Static `HTTP 200` pre-renderer (`148` HTML pages, `147` `sitemap.xml` URLs, quality-gated `/heroes/<slug>/`, `/status/` `noindex, follow`), exact `scoreLaneGroup` parity, `"glory:7"` slice lookup, split Direct Lane vs Teamwide Threats, draft-valid synergies, `Official GMS`-only SEO headlines.
  - Dual-mount `resolveAppBasePath()`, clean path routing + legacy `#/` `replaceState` redirect, real `<a href>` links across nav/heroes, `TierListView` semantic `<h1>`.
  - Player-intent-first `README.md` with 6 descriptive HTML hub links (no 133-hero spam), updated `AGENTS.md`, `ARCHITECTURE.md`, `UX_DESIGN.md`, and `QA_GATE.md`.

### Feature F6: 2-Source Reference Data & Wednesday Refresh (`2026-12-25` — Done)
- **`F6-S1` (`Done` — `data-engineer`)**: Dynamic `<cdn_base>` + `official_articles` discovery, `src/mlbb_ds/scraper/reference.py` (`mlbb-ds sync-reference`), diff-only `assets/reference/` (`171` icons), `recommendmasterplan` watcher, and `.github/workflows/weekly_reference_sync.yml` (`cron: "0 2 * * 3"`, `repo-data-write`, `GITHUB_STEP_SUMMARY`, `deploy_pages.yml` chaining).
- **`F6-S2` (`Done` — `data-engineer` + `data-science-developer`)**: `src/mlbb_ds/dataset/reference_builder.py` producing `equipment` (`152`, `151/152` gold cost), `emblems` (`7`), `emblem_talents` (`26/26`), `battle_spells` (`12/12` cooldowns), `official_patches` (`4`), and `reference_freshness.json`; zero-download local `assets/heroes/` reconciliation restoring `squarehead` (`125`) & `portrait` (`134`) in `heroes.min.json`.
- **`F6-S3` (`Done` — `quality-assurance` + `business-analyst`)**: Offline `tests/test_reference.py`, `tests/test_discovery.py`, `tests/test_workflows.py`, `ruff` + `pytest` (`53/53`), `web/` typecheck/Vitest/build (`56/56`, `149` HTML pages), and full doc sync (`README.md`, `data/README.md`, `AGENTS.md`, `ARCHITECTURE.md`, `BACKLOG.md`, `QA_GATE.md`).

### Feature F7: Hero Builds Sync, Official Equipment Mapping & UI (`2026-12-25` — Done)
- **`F7-S1` (`Done` — `data-engineer`)**: Added `MLBBCORE_*` config, single-GET `mlbbcore_builds` collector in `src/mlbb_ds/scraper/reference.py` (SHA/day diff + soft-fail isolation), `--builds/--no-builds` in `cli.py`, and `include_builds` in `.github/workflows/weekly_reference_sync.yml`.
- **`F7-S2` (`Done` — `data-engineer` + `data-science-developer`)**: Mapped `2,934` builds (`133/134` heroes, `56/57` exact `equip_id` + Floryn `10001` `hero_exclusive`, `11/11` spells, `7/7` emblems, `26/26` Fandom talents) into `hero_builds` & `build_item_mapping`, and exported lazy `data/web/hero_builds.min.json` (`~44.5 KiB` gz, eager boot `165.12 KB` gz `< 200 KB`).
- **`F7-S3` (`Done` — `frontend-developer` + `ui-ux-designer` + `quality-assurance`)**: Built `HeroBuildsSection.tsx` (lane switcher, rank fallback, official item/emblem/spell/talent popovers, `MLBB Core (3rd-Party)` badge), staged `74` referenced icons via `sync-static.mjs`, added **Data Sources & Attribution** credits in `README.md`, `data/README.md`, `StatusView.tsx`, and `App.tsx` footer, and added unit tests (`heroBuilds.test.tsx`, `test_reference.py`, `test_web_export.py`, `test_workflows.py`).

### Feature F8: Cross-Lane Fuzzy Search, Draft Build Intelligence, Armory & Custom Build Lab (`2026-12-25` — In QA)
- **`F8-S1` (`Done` — `data-science-developer` + `data-engineer`)**: Exported lazy `data/web/reference_catalog.min.json` (all `152` items w/ recipes, `7` Lv. 60 emblems, `26` talents, `12` spells; excluded from `165.19 KiB` gz eager boot) and updated `sync-static.mjs` to stage all `171` official icons.
- **`F8-S2` (`Done` — `frontend-developer`)**: Added shared `heroSearch.ts` (cross-lane bypass + Damerau-Levenshtein fuzzy matcher across Draft Picker, Tier List, Hero Explorer, and Build Lab), `DraftSlotBuildPreview.tsx` (lazy quick-build Popover on mobile & desktop), `counterItems.ts` + Draft `Counter-Items` 3rd Advisor tab, and expanded `HeroBuildsSection.tsx` (quick-jump pills, inline Spells/Emblem+Talent combos, `Show Item Details` toggle, `Customize in Build Lab →`).
- **`F8-S3` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Added 5-tab nav (`Meta`, `Draft`, `Heroes`, `Armory`, `Trust`), `ArmoryView.tsx` (`/armory/{items,spells,emblems}/`), `buildStats.ts` (23 official stat patterns, `40%`/`45%` CDR & `100%` Crit cap warnings, `?h&l&s&e&t&i` URL sharing), and `BuildLabView.tsx` (`/build/`).
- **`F8-S4` (`Done` — `frontend-developer` + `quality-assurance` + `business-analyst`)**: Extended `generate-seo-llms.mjs` (`19` Wave-1 hubs incl. `/armory/*` & `/build/`, `20` split `/llm/*.txt` files incl. `equipment.txt`/`spells.txt`/`emblems.txt`), added Vitest suites (`heroSearch.test.ts`, `buildStats.test.ts`, `counterItems.test.ts`, `armoryAndBuildLab.test.tsx`), and synced docs.

### Feature F9: Full 6-Item Builds + `flexItems` Situational Swaps via `mlbbhub.com` (`2026-12-26` — Done)
- **`F9-S1` (`Done` — `data-engineer`)**: Added polite `mlbbhub.com/heroes/<slug>` RSC JSON extractor (`robots.txt: Allow: /`, avoiding `/api/`, `max_concurrency=2`, `0.4s` pacing) in `src/mlbb_ds/scraper/reference.py`, `--full-builds/--no-full-builds` CLI option, and `include_full_builds` input in `.github/workflows/weekly_reference_sync.yml`. Live sync collected **`134/134` heroes (`0` errors)**.
- **`F9-S2` (`Done` — `data-engineer` + `data-science-developer`)**: Mapped `402` full 6-item builds (`hero_full_builds.{parquet,csv}`, `0` unmapped talents/spells/emblems/equipment) onto official IDs and exported additive `full_builds` inside lazy `data/web/hero_builds.min.json` (eager boot unchanged at `165.19 KiB` gz `< 200 KiB`).
- **`F9-S3` (`Done` — `frontend-developer` + `ui-ux-designer` + `business-analyst`)**: Upgraded `HeroBuildsSection.tsx` (6-item primary build switcher, `CORE` badges, blessing, `TalentIcon`, `flexItems` swap cards with `Replaces` & `trigger` + Build Lab test link, collapsible `mlbbcore` WR% panel), `DraftSlotBuildPreview.tsx`, `BuildLabView.tsx` (6-item presets), `StatusView.tsx` / `App.tsx` credits, and revamped `README.md`.

### Feature F10: Clean Boot Blessings, Artifact Sweep, `MLBB DraftIQ` Rebrand & Friendly Docs (`2026-12-26` — Done)
- **`F10-S1` (`Done` — `data-engineer` + `data-science-developer`)**: Fixed `172/402` raw Python-dict `blessing` strings via `extract_blessing_name()`, surfaced `7` optional Roam/Jungle blessing swaps (`kind: "blessing"`) in `hero_full_builds` & `hero_builds.min.json`, and tightened `clean_moonton_markup()` / `_format_skill_desc()` to remove `(Current:  )` and double-space token gaps (`0` JSON/markup hits across all 7 web bundles; eager boot `165.19 KiB` gz `< 200 KiB`).
- **`F10-S2` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Moved blessings off **Recommended Battle Spell** onto the **Movement boots/shoes** card & popover (`Roam · Conceal`, `Jungle · Ice Retribution`), added boot-blessing badge to `DraftSlotBuildPreview.tsx`, rendered `kind: "blessing"` swap cards, polished `BuildLabView.tsx` dropdown labels (`No spell`/`No emblem`/`No talent`), and rebranded site to **`MLBB DraftIQ by MrOffscreenMVP`** (preserving `localStorage` keys) across header, footer, `index.html`, and `generate-seo-llms.mjs` (`154` HTML pages + `llms.txt` + `20` `/llm/*.txt`).
- **`F10-S3` (`Done` — `business-analyst` + `quality-assurance`)**: Creatively revamped `README.md`, added welcoming `CONTRIBUTING.md` (inviting players, devs, Claude Code, Antigravity, Cursor & Codex contributors), humanized `data/README.md`, synced `AGENTS.md` / `ARCHITECTURE.md` / `BACKLOG.md`, and verified zero coding artifacts across all 12 rendered routes.

### Feature F11: Counter Data Quality, Real Skill Combo Icons & Clickable Meta Heroes (`2026-12-26` — Done)
- **`F11-S1` (`Done` — `data-science-developer`)**: Excluded noisy `days_window < 7` tiny-sample rows and rejected raw `|lift| > 0.15` anomalies from `hero_rank_subheroes` in `matchup_model.py` (`0` fake `±0.15` clipped edges down from `1,091`; `counter_model` CV `val_rmse` improved from **`0.0747` → `0.0298`**; eager boot dropped to **`161.64 KB` gz**).
- **`F11-S2` (`Done` — `data-engineer` + `frontend-developer`)**: Extracted nested `item["data"]["skillid"]` + `item["data"]["skillicon"]` into `hero_combos.{parquet,csv}` (`skill_icons`), exported mapped `steps[]` + title-cased headings in `hero_details.min.json`, and updated `HeroesView.tsx` to render `[icon] S3 → [icon] S2 → [icon] S1` sequences + an honest **New / low-data hero** banner when `< 15` observed counter edges exist (e.g. Dori).
- **`F11-S3` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Wrapped `<HeroAvatar>` + hero name/meta in semantic `<a href="${appBasePath}heroes/${heroSlug}/">` links on both mobile cards and desktop table rows in `TierListView.tsx` (wired via `App.tsx`, keeping `[+ Draft]` separate). *(Light mode explicitly skipped per user decision to keep dark UI regression-free.)*

### Feature F12 (Phase 2): Calibrated DraftEngine Weighting & Rule-Based Draft-Aware Build Swaps (`2026-12-26` — Done)
- **`F12-S1` (`Done` — `data-science-developer` + `frontend-developer`)**: Added strict Python↔TS parity weighting in `draft_engine.py` & `draftEngine.ts`: `OBSERVED_EDGE_WEIGHT=1.0`, `PREDICTED_EDGE_WEIGHT=0.55` (uncertainty shrinkage for low-data/predicted pairs), `SAME_LANE_WEIGHT=1.25`, `CROSS_LANE_WEIGHT=0.95`, preserving `P(A vs B) + P(B vs A) == 1.0`, plus matching `|lift| <= MAX_MATCHUP_LIFT` filtering inside Python `DraftEngine._get_counter_data()`.
- **`F12-S2` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Added `suggestBuildSwapsForAlly()` in `counterItems.ts` and the **Draft-Aware Build Swaps** card inside `DraftView.tsx` → **Counter-Items** tab (ally hero selector chips, explicit **`Rule-Based Suggestion`** badge, `Already covered ✓` status, non-boot/non-core swap suggestions, and 1-tap `Test in Build Lab →` deep link).

### Feature F13: Parameterized 5-Fold CV Matchup Training, Honest Model Age UX & Separated CI Refreshes (`2026-12-26` — Done)
- **`F13-S1` (`Done` — `data-science-developer` + `data-engineer`)**: Parameterized `MatchupTrainingConfig` and `mlbb-ds analyze` CLI flags (`--matchup-ranks`, `--matchup-days`, `--subhero-ranks`, `--subhero-days`, `--min-appearance`, `--max-abs-lift`, `--cv-folds`) defaulting to clean `30d` `mythic/honor/glory` matchups (`>= 0.2%` pick rate) + `15d/30d` `all/epic/legend/mythic` subheroes, **rejecting** `|lift| > 0.15` anomalies (never clipping), per-model regularization (Counter `ridge=2000, als_r=4, als_reg=10`; Synergy `ridge=25, als_r=8, als_reg=2.5`), and **5-fold unordered-pair-grouped CV** (Counter **`57.2%` → `62.4%`**, `val_rmse` **`0.0511` → `0.0279`**; Synergy **`60.3%` → `72.1%`**, `val_rmse` **`0.0732` → `0.0363`** vs `0.0488` baseline). Mirrored `>±15%` & `<0.2%` filtering into `web_export.py` `slice_overrides` (bringing 6-slice eager boot back down to **`185.10 KB` gz `< 200 KB`**).
- **`F13-S2` (`Done` — `data-engineer`)**: Separated unnecessary refreshes across `.github/workflows/`: skipped `mlbb-ds analyze` in `weekly_reference_sync.yml` and `sync_images.yml` (short-circuiting `sync_images.yml` when zero assets changed), defaulted `seasonal_static_sync.yml` & `weekly_refresh.yml` `matchup_days` to `"30"` (`1,608` → `804` reqs), gated `seasonal_static_sync.yml` `analyze` on `sync_matchups == true`, and passed explicit training flags in CI.
- **`F13-S3` (`Done` — `frontend-developer` + `ui-ux-designer` + `business-analyst` + `quality-assurance`)**: Exported `training_config` and true `data_freshness` (`matchups_snapshot_date`, `rank_stats_snapshot_date`, `latest_patch_title`, `latest_patch_published_iso`, `matchups_hero_count`, `is_stale_vs_patch`) into `model_metrics.json` & `manifest.min.json`; updated `StatusView.tsx` with **Model Age & Refresh Guidance** (`Fresh` / `Post-Patch Settling` / `Refresh Recommended`), Training Window summary, and separated 4-row refresh cadence card. Updated tests and all repo/agent docs.

### Feature F14: Merged Draft `Fight Plan` (All 5 Allies Focus/Avoid + Counter-Items) (`2026-12-26` — In QA)
- **`F14-S1` (`Done` — `data-science-developer` + `frontend-developer` + `domain-expert`)**: Created pure client-side `web/src/engine/fightPlan.ts` (`0` extra boot bytes) producing strictly disjoint Focus (Top 2–3) / Avoid (Top 1–2) lists per Blue hero with honest thresholds (`Strong`, `Edge`, `Even`, `Watch Out`, `Hard Threat`), `Official GMS` vs `Kit Model Est.` provenance, `Rule-Based Fit` tags enriched by lazy `hero_details.min.json` skill text, per-ally `suggestBuildSwapsForAlly()`, and `Buy on:` tags for the team counter-item checklist.
- **`F14-S2` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Built `web/src/components/FightPlanPanel.tsx` and merged `Counter-Items` into the **`Fight Plan`** tab in `DraftView.tsx` — zero auto-switching, zero `"Me"` mode, zero Red-plan toggle, subtle 5v5-locked hint line below the board, clickable `<a href>` hero links on every ally & enemy card straight to full builds, and collapsible Team Counter-Item Checklist.
- **`F14-S3` (`Done` — `business-analyst` + `quality-assurance`)**: Added `web/src/__tests__/fightPlan.test.ts` + Draft Room integration test in `draftRoom.test.tsx`, fixed visual/domain QA polish (Tank/Fighter counter-item mapping, `-0.0%` formatting, `guard` anti-heal false positive, strict target Max-HP shred regex, long-range Pharsa label, orphan-free fit-tag line), synced `AGENTS.md`, `README.md`, `UX_DESIGN.md`, `ARCHITECTURE.md`, `BACKLOG.md`, and recorded `APPROVED` in `QA_GATE.md`.

### Feature F15: Equipment `popular` Dataset & Armory Defaults (`2026-12-26` — Done)
- **`F15-S1` (`Done` — `data-engineer` + `data-science-developer`)**: Added `build_popular_equipment_table()` in `reference_builder.py` → `data/processed/popular.{parquet,csv}` (`152` rows, `54` ranked real completed items, `is_special` flagging potions/`0g`/non-salable items; no model retrain).
- **`F15-S2` (`Done` — `data-science-developer`)**: Enriched & sorted lazy `data/web/reference_catalog.min.json` in `web_export.py` (`0` extra eager boot bytes; `185.10 KiB` gz `< 200 KiB`).
- **`F15-S3` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Created shared `web/src/engine/equipmentFilter.ts`; updated `ArmoryView.tsx` to default `Completed` + `Popular`, add Sort `<select>`, sink potions/`0g` items to bottom, and show `#1 · 94h` popularity pills.

### Feature F16: Top-Level `Build` Tab, Visual Icon Pickers & Slot Filtering (`2026-12-26` — Done)
- **`F16-S1` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Promoted Custom Build Lab to 6th top-level nav tab (`Meta | Draft | Heroes | Build | Armory | Trust`) in `BottomNav.tsx` and `ContextBar.tsx` (`768px` clearance `118px`, `360px` `60×60px` targets).
- **`F16-S2` (`Done` — `frontend-developer` + `domain-expert`)**: Replaced all 5 text `<select>` dropdowns in `BuildLabView.tsx` with Radix `Dialog` visual icon pickers (`12/12` spells, `7/7` emblems, `26/26` talents). Verified hero base stats absent from all raw/processed datasets → skipped cleanly.
- **`F16-S3` (`Done` — `frontend-developer` + `quality-assurance`)**: Reused `equipmentFilter.ts` inside Build Lab equipment slot picker (`Completed` + `Popular` default, `shrink-0 whitespace-nowrap` badges), hardened `?h&l&s&e&t&i` URL sync & clipboard fallback, and added `equipmentFilter.test.ts` + expanded `armoryAndBuildLab.test.tsx`.

### Feature F17: LLM-First Knowledge Feeds, Citations & AI-Friendly `robots.txt` (`2026-12-26` — Done)
- **`F17-S1` (`Done` — `data-engineer` + `frontend-developer` + `business-analyst`)**: Expanded `web/public/robots.txt` to explicitly allow all major search & AI crawlers and upgraded `generate-seo-llms.mjs` to emit `llms.txt` (`7.5 KiB`) + **`157` split `llm/*.txt` files** (adding `equipment-popular.txt`, `faq.txt`, `builds-index.txt`, and **`134` per-hero `llm/heroes/<slug>.txt` files**), all carrying explicit citation & visit-website directives for **MLBB DraftIQ by MrOffscreenMVP**.

### Feature F18: 10/10 LLM Knowledge Ecosystem (`2026-12-26` — Done)
- **`F18-S1` (`Done` — `technical-architect` + `data-science-developer`)**: Switched `generate-seo-llms.mjs` from silent `:1` to `DEFAULT_LLM_TIMEFRAME = "7"` (`Past 7 days`, matching `glory:7` matchups & `50.00%` pick-weighted WR), surfaced true `data_freshness` snapshot dates & official patch (`2.2.38` / `2.2.38a`), and added low-sample `< 0.5%` presence & missing `mlbbcore` notes.
- **`F18-S2` (`Done` — `data-engineer` + `frontend-developer`)**: Added `normalize_reference_text()` in `reference_builder.py` (with `test_reference.py` coverage) + `cleanProse()`/`formatSkillMeta()`/`normalizeComboTitle()`/`stripSharedBootPassive()` in `generate-seo-llms.mjs`, deduplicated Roam/Jungle headers (`equipment.txt` `68.8 KB → 38.5 KB`), compacted `builds-index.txt` (`28.6 KB → 14.1 KB`), replaced duplicate bottom citations with a 1-line link, and added `&l=<lane>` to all 670 Build Lab URLs.
- **`F18-S3` (`Done` — `frontend-developer` + `ui-ux-designer`)**: Added single-fetch `llm/meta-summary.txt` (`158` split files total), `<link rel="alternate">` in `web/index.html`, dynamic `${heroCount}x${heroCount}` JSON-LD (replacing hardcoded `133x133`), and expanded `llms.txt` Domain Rules (`low-pick`, window consistency, Empirical Bayes smoothing).
- **`F18-S4` (`Done` — `quality-assurance` + `business-analyst`)**: Added `web/src/__tests__/llmQuality.test.ts`, aligned `statusView.test.tsx` & `seoRouting.test.ts` to `:7`, verified `0` defects across all `159` LLM files, and synced docs + `QA_GATE.md`.

### Feature F19: Zero-Dependency M4 Static Blend & Precision Hard-CC `skill_tags` Backfill (`2026-12-26` — Done)
- **`F19-S1` (`Done` — `data-engineer` + `domain-expert`)**: Implemented `parse_skill_tags_from_desc()` in `dataset/builder.py` to backfill `heroes.skill_tags` whenever Moonton omits `skilltag` — strictly excluding plain slows (`soft_cc`) and self-pulls (e.g. Fanny's Steel Cable) from `"cc"` (`101/134` hard CC, `117/134` `soft_cc`, `87/134` `mobility`, `60/134` `sustain`, `13/134` `true_dmg`).
- **`F19-S2` (`Done` — `data-science-developer`)**: Extracted pure-NumPy static features (`matchup_features.py`, `102` rich static cols + lean `31 -> 12` SVD, zero pairwise `min_win_rate` curves) and deterministic solvers (`matchup_solvers.py`: 2-loop L-BFGS, spectral-init skew-symmetric/symmetric low-rank factorization with MNAR interval-censoring loss, and second-order histogram GBDT with inner-OOF graph SVD). Replaced dead Stage 2 ALS in `matchup_model.py` with CV-tuned M4 blend (Counter `w=0.60`: RMSE `0.028974 -> 0.020872`, `rho +0.1221 -> +0.6941`, Sign `55.7% -> 82.9%`, NDCG@5 `0.6163 -> 0.8827`; Synergy `w=0.65`: RMSE `0.036259 -> 0.024320`, `rho +0.6132 -> +0.8492`, Sign `72.1% -> 89.7%`, NDCG@5 `0.8365 -> 0.9425`; exact `symmetry_max_error = 0.0`; `draftEngine.ts` `PREDICTED_EDGE_WEIGHT=0.55` retained pending live UI review).
- **`F19-S3` (`Done` — `business-analyst` + `quality-assurance`)**: Added precision hard-CC & M4 determinism/symmetry/schema unit tests, updated `weekly_refresh.yml` / `seasonal_static_sync.yml` (`--subhero-ranks mythic --subhero-days 30`), updated `web/src/data/types.ts`, synced docs (`AGENTS.md`, `data/README.md`, `BACKLOG.md`, `QA_GATE.md`), and verified `ruff`, `pytest`, `mlbb-ds build && analyze --export-web`, and `web/` `typecheck`/`test`/`build`.
