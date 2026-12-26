# MrOffscreenMVP — Technical Architecture Blueprint (`MLBB DraftIQ`)

**Author**: Technical Architect  
**Status**: Active Blueprint (`F1`–`F10` Done & `APPROVED` in `QA_GATE.md`; `MLBB DraftIQ by MrOffscreenMVP` rebrand + clean boot blessings attached to Movement boots)  
**Target Delivery**:
1. Optimized **Weekly Automated + Customized On-Demand** GitHub Actions data refresh & analytics pipeline (`weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml` with `repo-data-write` concurrency).
2. Fast, **mobile-first (`360px`–`390px` primary, `1280px+` desktop bonus)** GitHub Pages Static Web Application (`web/`) consuming compact web-optimized data bundles (`< 200 KB` gz boot) and `assets/heroes/`.
3. **Independent QA Release Gate** (`.agents/team/QA_GATE.md`) enforced before any push to the repository.

---

## 1. End-to-End System Architecture

The platform is structured as a decoupled 4-stage pipeline where each stage communicates strictly through versioned file contracts in the repository—requiring **zero backend servers** at runtime on GitHub Pages.

```mermaid
flowchart TD
    CMS["Moonton CMS & GMS APIs"] --> P1["Phase 1: Data Collection & Builder (src/mlbb_ds/scraper, dataset)"]
    P1 -->|"data/raw/ + data/processed/*.parquet,.csv + meta.json"| P2["Phase 2: Analytics & Web Exporter (src/mlbb_ds/analytics)"]
    P1 -->|"assets/heroes/<id>/<kind>.<ext> + image_manifest.json"| Assets["Static Image Assets (assets/heroes/)"]
    P2 -->|"data/analytics/*.parquet,.csv + model_metrics.json"| Analytics["Pre-Computed Analytics Store"]
    P2 -->|"mlbb-ds export-web -> data/web/*.min.json"| WebData["Compact Web Bundle (data/web/)"]
    WebData --> Build["Phase 3: Vite + TypeScript Build (web/)"]
    Assets --> Build
    Build -->|"dist/ ( ./ relative base )"| Pages["GitHub Pages Static App"]
    P1 --> QA["Independent QA Gate (.agents/team/QA_GATE.md)"]
    P2 --> QA
    Build --> QA
    QA -->|"APPROVED only"| Push["Git Push / Pages Deploy"]
```

### Stage Responsibilities & Invariants

| Stage | Module / Location | Core Responsibility | Key Invariants |
| :--- | :--- | :--- | :--- |
| **Phase 1 — Collection & Normalization** | `src/mlbb_ds/scraper/`, `src/mlbb_ds/dataset/builder.py` | Polite CMS discovery (`basev4`), rank tables (`sync-ranks`), diff-only images (`sync-images`), static details/combos (`sync-static`), deep matchups (`sync-matchups`), Parquet/CSV normalization (`build`). | Polite pacing + circuit breaker; `--force` bypasses checkpoints; combo failures surface in `SyncSummary`; `hero_images.local_path` preserves actual CDN extensions (`.png`, `.jpg`, `.webp`). |
| **Phase 2 — Analytics & Web Exporter** | `src/mlbb_ds/analytics/` (`tier_list.py`, `matchup_model.py`, `draft_engine.py`, `web_export.py`) | Empirical Bayes tier lists (`S+`–`D`), hybrid Kit-Ridge + ALS `N × N` counter/synergy matrices, 5v5 draft scoring, and compact JSON bundle generation (`export-web`). | Counter sign: `> 0` means `hero_id` counters `opponent_id`. Synergy sign: `> 0` means strong duo. CV evaluates strictly on raw observed edges (no mirrored/prior leakage). |
| **Phase 3 — Static Web App** | `web/` (Vite + TypeScript + hash routing + `./` base path) | Mobile-first SPA with 4 core views: **Meta Tier List**, **5v5 Draft Room & Counter/Ban Advisor**, **Hero & Matchup Explorer**, and **Data/Model Freshness**. | Zero runtime Parquet/CSV parsing; consumes `data/web/*.min.json` + exact `local_path` images; works under any GitHub Pages subpath (`https://<user>.github.io/<repo>/`). |
| **Stage 4 — CI/CD & Independent QA** | `.github/workflows/`, `.agents/team/QA_GATE.md` | Automated weekly refresh (`weekly_refresh.yml`: Sun `01:30 UTC`, parameterized 5-fold CV `analyze`), diff-only image sync (`sync_images.yml`: Sun `03:00 UTC`, skips `build`/`export-web` if unchanged, **no model retrain**), Wednesday reference sync (`weekly_reference_sync.yml`: **no model retrain**), manual seasonal/patch sync (`seasonal_static_sync.yml`: default `30d` matchups, `analyze` gated on `sync_matchups`), Pages deploy, and mandatory QA gate. | Concurrency-guarded (`repo-data-write`); **no `git push` without QA `APPROVED`**. |

---

## 2. Audit Findings Addressed by This Architecture

1. **Data Engineering Gaps**:
   - `hero_combos.csv` / `hero_combos.parquet` currently have **0 rows** (39-byte header) because `sync-static --combos` has not populated raw combo JSONs and `StaticCollector.sync` (`src/mlbb_ds/scraper/collectors.py:287-307`) silently swallows `Exception` with `continue` instead of recording failures.
   - `RankTableCollector.sync` (`collectors.py:510-545`) and `MatchupCollector.sync` (`collectors.py:710-760`) lack a `--force` flag to bypass `CheckpointStore` when re-running on the same UTC date.
   - `MatchupCollector.sync` executes requests strictly sequentially across `(rank, days, hero_id, endpoint)` despite `PoliteGmsClient` already supporting bounded concurrency.
   - `sync_images.yml` initially lacked `mlbb-ds analyze` / `export-web`, and `daily_collect.yml` lacked a `concurrency` group *(addressed in Batch 2 `F1-S3` by evolving `daily_collect.yml` into `weekly_refresh.yml` and wiring `build` + `analyze` + `export-web` + `repo-data-write` concurrency across all refresh workflows)*.
2. **Data Science & Modeling Gaps**:
   - **CV Leakage / Contamination** (`matchup_model.py:183-209`, `_build_training_list` lines `265-295`): `val_pairs` is sliced from `pairs` *after* injecting mirrored directions (`-val * 0.85` / `val`) and `hero_relations` soft priors (`0.015` / `±0.018`), so CV RMSE/MAE/sign accuracy evaluate against synthetic targets rather than strictly held-out raw observed edges.
   - **Unclipped Outliers** (`matchup_model.py:244-258`): Raw `increase_win_rate` spikes up to `+0.5996` (low-sample GMS edge noise) skew ridge/ALS residuals and `observed_lift` outputs.
   - **Falsy `0.0` Bug** (`matchup_model.py:355`): `synergy_obs.get((i, j)) or synergy_obs.get((j, i))` treats an exact `0.0` observed synergy lift as missing and falls back to the opposite direction or `None`.
   - **Scale Mismatch in `contest_rate`** (`tier_list.py:60`): `hero_rank_stats.csv` stores `pick_rate` as normalized hero share (~`0.002`–`0.02`, summing to ~1.0 across 133 heroes) while `ban_rate` is per-match ban rate (~`0.0`–`0.5+`). Adding `pick + ban` underweights pick presence by ~10× (since 10 heroes are picked per match).
   - **Draft Composition Gaps** (`draft_engine.py:169-203`): `_composition_score()` checks duplicate `gold` lane and total `tank + support` / `cc`, but misses **double jungle**, **double mid**, and **physical/magic damage balance** checks.
   - **Browser Payload Weight**: Raw `data/processed/*.csv` + `data/analytics/*.csv` total ~9.8 MB (with `hero_rank_subheroes.csv` at 3.27 MB and matrices/tier lists at 1.0–1.4 MB each), unsuitable for mobile browser startup.
3. **Frontend & Domain Contract Gaps**:
   - **Mixed Image Extensions**: `assets/heroes/<id>/` contains `.png`, `.jpg`, and `.webp` (e.g., `head.png`, `head_big.jpg`, `squarehead.jpg`, `portrait.png`), matching `builder.py:502-503` but contradicting `data/README.md:26` (`<kind>.png`).
   - **Missing Web App**: No `web/` SPA or GitHub Pages deployment workflow existed initially *(addressed across Batches 3–5: `web/` scaffold & `#/tier-list` in Batch 3 `F4-S1`/`F4-S2`, `#/draft` & `DraftEngine` in Batch 4 `F4-S3`, and `#/heroes`, `#/status`, `deploy_pages.yml`, & `ci.yml` Node 20 checks in Batch 5 `F4-S4`/`F5-S1`)*.

---

## 3. Feature Split-Up Design (5 Cohesive Features)

To enable parallel specialist execution with crisp integration boundaries, work is split into **5 Features**:

| ID | Feature Name | Primary Owners | Rationale for Split | Upstream Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **F1** | **Pipeline Hardening & Weekly/Custom Refresh** | Data Engineer | Isolates all scraper reliability (`--force`, combo telemetry, bounded matchup concurrency) and GitHub Actions data-collection scheduling/concurrency from analytics math and UI. | None (first foundational layer) |
| **F2** | **Analytics Calibration, Model Integrity & Draft Engine** | Data Science Developer (+ Domain Expert) | Fixes statistical/modeling bugs (`contest_rate`, CV leakage, outlier clipping, `0.0` falsy check, `_composition_score` rules + `ally_lanes`/`enemy_lanes` slot overrides) so all downstream tables, CLI, and web payloads are trustworthy. | F1 (benefits from populated `hero_combos` / reliable raw tables; code fixes can start immediately in parallel) |
| **F3** | **Compact Web Data Contract & Asset Manifest Alignment** | Data Science Developer + Data Engineer | Decouples internal Parquet/CSV storage from browser-ready payloads via `mlbb-ds export-web` (`data/web/*.min.json`, including observed-edge bitsets) and resolves the `local_path` image-extension contract across `data/README.md`, `AGENTS.md`, and `README.md`. | F2 (for calibrated tier/matrix/draft outputs) |
| **F4** | **GitHub Pages Interactive Web App (`web/`)** | Front-End Developer (+ UI/UX Designer, Domain Expert, BA) | Isolates the static Vite + TypeScript SPA (Meta Tier List, 5v5 Draft Room + Ban/Counter Advisor, Hero & Matchup Explorer, Data/Model Freshness) behind the F3 JSON schema contract and `UX_DESIGN.md` spec so UI development proceeds cleanly. | F3 (consumes `data/web/*.min.json` contract; scaffolding can start immediately against contract fixtures) |
| **F5** | **CI/CD Pages Deployment & Independent QA Release Gate** | Data Engineer + Front-End Developer + Quality Assurance | Separates production build/deploy automation (`.github/workflows/deploy_pages.yml`, `ci.yml` web build check) and end-to-end independent verification (`QA_GATE.md`) from feature coding. | F1, F2, F3, F4 |

### Feature Dependency Flow

```mermaid
flowchart LR
    F1["F1: Pipeline Hardening & Weekly/Custom Refresh"] --> F3["F3: Compact Web Contract & Asset Fix"]
    F2["F2: Analytics Calibration & Draft Engine"] --> F3
    F3 --> F4["F4: GitHub Pages Interactive Web App"]
    F1 --> F5["F5: CI/CD Pages Deploy & QA Release Gate"]
    F4 --> F5
```

---

## 4. Cross-Agent Task Division Matrix

| Role | F1: Pipeline & Refresh | F2: Analytics & Draft | F3: Web Bundle & Docs | F4: GitHub Pages App | F5: CI/CD & QA Gate |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Technical Architect** | Reviews workflow triggers, concurrency groups, & `--force` CLI contract | Approves CV split methodology & `DraftEngine` slot-override parity | Defines `data/web/*.min.json` schema (incl. observed bitsets) & `./` asset path contract | Approves `UX_DESIGN.md` feasibility, SPA state architecture, routing, & bundle size budget | Reviews Pages workflow & coordinates QA defect triage |
| **Business Analyst** | Decomposes F1 into Stories/Tasks in `BACKLOG.md` | Decomposes F2 into Stories/Tasks with metric AC | Decomposes F3 schema & doc-sync tasks | Decomposes F4 tabs/user flows & acceptance criteria aligned with `UX_DESIGN.md` | Tracks story statuses to `Done`; ensures zero unverified claims |
| **Domain Expert** | Validates default weekly rank/window coverage (`glory`, `honor`, `mythic`, `all`) | Defines `contest_rate` 5v5 scaling, outlier bounds (`±0.15`), double jungle/mid & phys/magic damage rules | Validates hero lane/role/specialty tags, Match Presence vs Pick Share, & combo display metadata | Co-designs Meta Tier List defaults (`glory` 7d, rank-delta), 6/8/10 bans, flex-slot UX, & Hero Explorer | Audits live recommendations & tier list plausibility against MLBB meta |
| **UI/UX Designer** (`ui-ux-designer`) | — | — | Defines provenance badge labels (`Official GMS` / `Kit Model Est.`), Match Presence formatting, & SVG lane/monogram fallbacks | Co-authors `.agents/team/UX_DESIGN.md` with Domain Expert (wireframes, dark MOBA tokens, WCAG AA contrast, `44px` touch targets, `<= 2`-tap draft flows) | Reviews rendered `web/` desktop/mobile UX, loading/empty states, & a11y parity before QA sign-off |
| **Data Engineer** | Implements `--force` in `RankTableCollector`/`MatchupCollector`, surfaces `sync_combos` errors, adds bounded concurrency to `MatchupCollector`, refactors workflows (`weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`) with concurrency guards | Ensures `hero_combos` & `hero_matchups` raw tables feed cleanly into `build` | Fixes `data/README.md` / `AGENTS.md` / `README.md` image extension docs; wires `export-web` into `build`/workflows | Copies/serves `assets/heroes/` & `data/web/` cleanly in build pipeline | Configures `deploy_pages.yml` & workflow permissions; fixes pipeline CI issues |
| **Data Science Developer** | — | Fixes `matchup_model.py` (raw-only CV val set, outlier winsorizing/clipping, `is not None` for `0.0` synergy), `tier_list.py` (`contest_rate` pick×10 scaling), `draft_engine.py` (double jungle/mid, damage-type balance, optional `ally_lanes`/`enemy_lanes`) | Implements `src/mlbb_ds/analytics/web_export.py` + `mlbb-ds export-web` CLI command producing quantized matrices, `counter_observed_bits`/`synergy_observed_bits`, & compact JSONs | Provides exact TypeScript/JS reference formula for client-side 5v5 `DraftEngine` parity (log-odds + slot overrides + comp checks) | Updates/adds unit tests (`tests/`) verifying CV integrity, `0.0` synergy, comp penalties, & `export-web` determinism |
| **Front-End Developer** | — | — | Validates JSON ergonomics & asset path resolution against `data/web/` fixtures | Builds `web/` per `UX_DESIGN.md` (Vite + TS, hash router, responsive mobile/desktop UI, 4 tabs, `DraftEngine` + Ban Advisor + SVG fallbacks) | Adds frontend typecheck/build verification (`npm run build`) & tests in `ci.yml` / `deploy_pages.yml` |
| **Quality Assurance** | Independently tests CLI `--force`, combo error handling, & workflow YAML validity | Independently verifies `model_metrics.json`, tier/matrix invariants, & `pytest -v` | Independently checks `data/web/` schema parity, gzipped sizes, & broken image paths = 0 | Independently inspects rendered SPA (desktop + mobile), console errors = 0, & draft math parity | **Maintains `.agents/team/QA_GATE.md`; holds absolute push veto** |

---

## 5. Data, Asset & GitHub Pages Contracts

### 5.1 Compact Web Bundle Contract (`data/web/`)

Generated deterministically by `mlbb-ds export-web` (and invoked automatically by default at the end of `mlbb-ds analyze`, configurable via `--export-web/--no-export-web`, and in all refresh workflows) into `data/web/`. Raw Parquet/CSV files remain the source of truth for Python/notebooks; **the browser exclusively fetches `data/web/*.min.json`**.

| File | Load Strategy | Contents & Schema Contract | Size Budget |
| :--- | :--- | :--- | :--- |
| `data/web/manifest.min.json` | Eager (App boot) | `generated_at_utc`, `last_updated_utc`, `season_start_time_ms`, `season_start_iso`, `ranks`, `rank_labels`, `timeframes`, `roles`, `lanes` (keyed by numeric CMS ID strings `"1"`–`"5"`, e.g., `"1": "EXP Lane"`, `"2": "Mid Lane"`, `"3": "Roam"`, `"4": "Jungle"`, `"5": "Gold Lane"`), `hero_count`, `model_metrics` (`counter_model`, `synergy_model`), `boot_gzip_bytes`, and `files` (`{path, rows, bytes, gzip_bytes, sha256}` for the 4 data files). | < 5 KB (~1 KB gz) |
| `data/web/heroes.min.json` | Eager (App boot) | Map keyed by `str(hero_id)` (ordered ascending `hero_id`): `{ id, name, roles: string[], lanes: string[], primary_lane, speciality: string[], difficulty, ability: [dur, off, ctrl, diff], skill_tags: string[], head_url, images: { head?, squarehead?, head_big?, portrait? } }`. Omits unused `smallmap`/`squarehead_big` to keep payload slim; every `images.*` value is the exact verified `local_path` from `hero_images` where `exists_locally == True` and disk file exists (UI falls back to `head` or `head_url`, **never** hardcoded `.png`). | < 75 KB raw (~9 KB gz) |
| `data/web/tier_lists.min.json` | Eager (App boot) | Compact **columnar integer-scaled `slices`-only** schema (`rate_scale: 10000`, `pick_scale: 100000`, `score_scale: 100`): `slices["<rank_tier>:<days_window>"] = { hero_id: number[], win_rate_i: number[], pick_rate_i: number[], ban_rate_i: number[], smoothed_wr_i: number[], meta_score_i: number[], tier: string[] }` sorted by `meta_rank` ascending (so `meta_rank = idx + 1`; UI computes **Match Presence** = `pick_rate * 10` and `contest_rate = clip(pick_rate * 10 + ban_rate, 0, 1)`, while `pick_rate` keeps normalized hero share `sum ≈ 1.0`). Omits pre-exploded lane/role tables (saving `~30 KB gz` so even 6-slice `hero_matchups` stays `< 200 KB gz`); `web/` (`F4-S2`) computes lane-specific & role-specific tier rankings client-side in `< 0.5 ms` from `slices` + `heroes` via exact `tier_list.py` `_score_group` parity. | < 180 KB raw (~45–50 KiB gz) |
| `data/web/matrices.min.json` | Eager / Tab-cached | Ordered `hero_ids: number[]` (`N = 133`, sorted ascending) + **Base Quantized Matrices**: `scale: 10000` (Int16 integers `round(score * 10000)`, `±3.2767` range) stored as flat row-major arrays `counter_base` & `synergy_base` of length `N * N`; **Provenance Bitsets**: `counter_observed_bits` & `synergy_observed_bits` (base64 bitsets, `ceil(N²/8) = 2,212 B` raw / `~1.5 KB` gz each, row-major `idx = a_idx * N + b_idx`, LSB-first bit `idx & 7` in byte `idx >> 3` = `1` iff `source == "observed"`); **plus** diff-only columnar `slice_overrides` keyed by `"<rank_tier>:<days_window>"`: `{ counter: { ia: number[], ib: number[], delta: number[] }, synergy: { ia: number[], ib: number[], delta: number[] } }` (where `delta = round((val - base_val) * scale)` for entries from `hero_rank_subheroes` & `hero_matchups` differing from base). | < 350 KB raw (~107 KiB gz) |
| `data/web/hero_details.min.json` | Lazy (Hero Explorer click) | Keyed by `str(hero_id)`: `{ story, skills: [{ index, name, cd, cost, desc, icon_url, tags }], relations: { strong: [{ target_id, desc }], weak: [...], assist: [...] }, combos: [{ combo_id, title, desc, skill_ids }] }`. | < 550 KB raw (~90 KiB gz) |

**Total Initial Boot Download**: `< 200 KiB` (`< 204,800 B`) gzipped across the 4 eager files (`~168–195 KB gz` depending on `hero_matchups` slice count, remaining `< 200 KB gz` even with 6-slice `hero_matchups`, down from ~9.8 MB raw CSVs).

### 5.2 Image Path Resolution Contract (Fixing Mixed Extensions)

- **Root Cause**: `DatasetBuilder._ingest_static_record` (`src/mlbb_ds/dataset/builder.py:502-503`) computes `ext = Path(urlparse(url).path).suffix or ".png"` and writes `local_path = assets/heroes/<hero_id>/<asset_kind><ext>`. Actual files on disk include `.png`, `.jpg`, and `.webp`.
- **Contract**:
  1. `data/README.md` (`hero_images` row) and `AGENTS.md` are updated from `<kind>.png` to `<kind>.<ext>`.
  2. `heroes.min.json` embeds the exact verified `local_path` (only when `exists_locally == True`, falling back to `head` or CDN URL if an optional asset kind is missing).
  3. Frontend (`web/`) configures Vite `base: "./"` and copies `data/web/` + `assets/heroes/` into `web/dist/` (via Vite `publicDir` or pre-build sync script `web/scripts/sync-static.mjs`) so all image `<img src="./assets/heroes/1/head_big.jpg" />` URLs resolve identically on `localhost`, PR previews, and `https://<owner>.github.io/<repo>/`.
  4. **Lane Icons Decision**: Do **not** sync lane icons into `assets/lanes/` (avoids extra `StaticCollector` / `image_manifest.json` / `sync_images.yml` complexity). `manifest.min.json` `lanes` is keyed by numeric CMS ID strings (`"1"`–`"5"`), so `web/` maps lane slug (`exp`/`mid`/`roam`/`jungle`/`gold`) ↔ CMS numeric ID to render `manifest.lanes[cmsId].icon` CDN URLs paired with 5 crisp inline `<svg>` fallbacks bundled directly in `web/`.

### 5.3 GitHub Actions Refresh & Pages Deployment Contract

| Workflow File | Triggers | Purpose & Steps | Concurrency & Permissions |
| :--- | :--- | :--- | :--- |
| `.github/workflows/ci.yml` | `push` / `pull_request` on `main` | Python 3.12 (`ruff check src tests`, `pytest -v`) + Node 20 (`npm ci`, `npm run typecheck`, `npm test`, `npm run build` in `web/`). | `concurrency: ci-${{ github.ref }}`, `cancel-in-progress: true` |
| `.github/workflows/weekly_refresh.yml` *(replaced `daily_collect.yml`)* | Weekly cron (`30 1 * * 0`, Sundays 01:30 UTC) + 9 `workflow_dispatch` inputs (`ranks`, `days`, `auto_static`, `sync_combos`, `sync_matchups`, `matchup_ranks`, `matchup_days`, `sync_images`, `force_refresh`) | Runs `discover --force --verify` (with Playwright fallback) → `sync-ranks` → optional `sync-images` / `sync-matchups` (passing `--force` when `force_refresh=true`) → `mlbb-ds build` → `mlbb-ds analyze` → `mlbb-ds export-web` → commits `data/` + `assets/` if changed, sets `outputs.data_changed`, and chains `deploy_pages.yml` (`deploy-pages` job) via `workflow_call` when `data_changed == 'true'`. | `concurrency: group: repo-data-write`, `cancel-in-progress: false`; `permissions: contents: write, pages: write, id-token: write` |
| `.github/workflows/sync_images.yml` | Weekly cron (`0 3 * * 0`) + `workflow_dispatch(force)` | `discover` → `sync-images` → `mlbb-ds build` → `mlbb-ds analyze` → `mlbb-ds export-web` → commits `assets/heroes/`, `data/raw/static/`, `data/processed/`, `data/analytics/`, `data/web/` if changed, sets `outputs.data_changed`, and chains `deploy_pages.yml` (`deploy-pages` job) via `workflow_call` when `data_changed == 'true'`. | `concurrency: group: repo-data-write`, `cancel-in-progress: false`; `permissions: contents: write, pages: write, id-token: write` |
| `.github/workflows/seasonal_static_sync.yml` | `workflow_dispatch` (`force_static`, `sync_combos`, `sync_matchups`, `matchup_ranks`, `matchup_days`) | `discover --verify` → `sync-static --force --combos` → `sync-matchups` → `mlbb-ds build` → `mlbb-ds analyze --no-export-web` → `mlbb-ds export-web` → commits `data/` if changed, sets `outputs.data_changed`, and chains `deploy_pages.yml` (`deploy-pages` job) via `workflow_call` when `data_changed == 'true'`. | `concurrency: group: repo-data-write`, `cancel-in-progress: false`; `permissions: contents: write, pages: write, id-token: write` |
| `.github/workflows/deploy_pages.yml` | `push` to `main` touching `web/**`, `data/web/**`, `assets/heroes/**`, `.github/workflows/deploy_pages.yml`, + `workflow_dispatch` + `workflow_call` | Checks out `ref: ${{ github.ref }}`, runs `npm ci && npm run build` (`sync-static` + `tsc --noEmit` + `vite build`) in `web/`, configures Pages (`actions/configure-pages@v5`), uploads `web/dist` (`actions/upload-pages-artifact@v3`), and deploys via `actions/deploy-pages@v4`. | `concurrency: group: pages`, `cancel-in-progress: false`; `permissions: pages: write, id-token: write, contents: read` |

> [!IMPORTANT]
> **GITHUB_TOKEN Push Chaining**: Commits pushed by `github-actions[bot]` using default `GITHUB_TOKEN` do **not** trigger `on: push` workflows like `deploy_pages.yml`. To deploy automatically after bot commits, `weekly_refresh.yml`, `sync_images.yml`, and `seasonal_static_sync.yml` expose `outputs: data_changed: ${{ steps.commit.outputs.changed }}`, grant `pages: write` and `id-token: write`, and invoke `deploy_pages.yml` via `workflow_call` in a downstream `deploy-pages` job gated on `data_changed == 'true'` (with `actions/checkout@v4` `ref: ${{ github.ref }}` so Pages builds the newly committed branch tip).

### 5.4 Web App Functional Surface Contract (`web/`)

1. **Routing & Layout**: Hash routing (`#/tier-list`, `#/draft`, `#/heroes`, `#/status`) with single-row `52px` sticky Context Bar (plus `>= 768px` desktop-only GitHub icon link), persistent `<footer aria-label="Site footer">` (`GitHub` + `llms.txt` links with `pb-[calc(72px+env(safe-area-inset-bottom))] md:pb-8`), sticky mobile bottom nav, desktop top nav, and dark esports slate theme per `.agents/team/UX_DESIGN.md`.
2. **Tab 1 — Meta Tier List**: Defaults to `rank_tier = "glory"` (Mythical Glory+) and `days_window = 7`; supports rank selector (`all`, `epic`, `legend`, `mythic`, `honor`, `glory`), timeframe (`1`, `3`, `7`, `15`, `30`), lane tabs (`All`, `exp`, `mid`, `roam`, `jungle`, `gold` — computed client-side in `< 0.5 ms` from `slices` + `heroes` via exact `tier_list.py` `_score_group` parity, mapping lane slug ↔ numeric CMS ID `"1"`–`"5"` for `manifest.lanes[cmsId].icon` + SVG fallbacks), role filter (with client-side `_score_group` role-normalized scoring option), search, sortable columns / 2-row mobile cards (`meta_score`, `smoothed_win_rate`, **Match Presence** `pick_rate * 10`, `ban_rate`, `contest_rate = clip(pick_rate * 10 + ban_rate, 0, 1)`), and **Rank Delta** comparison toggle (e.g., `glory` vs `epic` or `7d` vs `30d`).
3. **Tab 2 — 5v5 Draft Room & Advisor**:
   - Interactive 10-slot lane board (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold` for Blue + Red; flex picks allowed; `< 640px` filled slots open a Radix `Popover` for `Replace Hero` / `Clear Slot`) + rank-aware Ban tray (stacked 2-row `44×44px` on `< 640px`, auto-defaults `6` bans for `epic`, `8` bans for `legend`, and `10` bans for `mythic`/`honor`/`glory`/`all`, with manual `6 | 8 | 10` override; only active `banLimit` slots exclude heroes).
   - **Flex-Pick Parity**: Both Python `DraftEngine.predict_draft` (`F2-S3`) and TS `draftEngine.ts` (`F4-S3`) accept optional `ally_lanes` / `enemy_lanes` overrides (`primary_lane` fallback when omitted/unassigned). Against unquantized Python Parquet `DraftEngine`, TS `predictDraft` preserves `±0.0005` (`5e-4`) parity (accounting for `scale=10000` `±5e-5` Int16 rounding across 35 matrix lookups in a 5v5 draft), and achieves exact parity on quantized `data/web/` inputs while avoiding false `Double Lane` penalties on valid flex picks.
   - Live **Win Probability Gauge** + decomposed advantage breakdown (`meta_edge`, `counter_edge`, `synergy_edge`, `comp_edge`), **Lane-Filtered Counter-Pick Recommender** (`recommend_picks`), and lightweight client-side **Ban Priority Advisor** (`O(133)` threat scorer combining active `contest_rate`, `meta_score`, positive counter lift vs locked allies, and open enemy lane relevance). Edges carry `Official GMS` (`slice_overrides` or `*_observed_bits` bit = 1) vs `Kit Model Est.` badges. Active draft + rank/timeframe state persists in `localStorage` (`try/catch` guarded).
4. **Tab 3 — Hero & Matchup Explorer**: Searchable/filterable 133-hero grid (`squarehead` → `head` → `head_url` → SVG monogram); clicking a hero opens a `100dvh`/`92dvh` mobile detail sheet or desktop split pane and lazy-loads `hero_details.min.json`, showing `head`/`portrait` header, kit radar/bars (`ability`), skill descriptions/CDs, official `combos` (rendered only when `combos.length > 0`), `relations`, top 10 **Counters**, **Countered By**, and **Best Synergies** for the active rank/window with `Official GMS` vs `Kit Model Est.` provenance badges.
5. **Tab 4 — Data & Model Freshness**: Displays `season_start_iso`, `last_updated_utc`, `generated_at_utc`, bundle integrity cards (`grid-cols-1 sm:grid-cols-2`), row counts, `model_metrics.json` (`val_rmse`, `baseline_rmse`, `val_mae`, `sign_accuracy`, `observed_edges`), manual GitHub Actions refresh link, and **View on GitHub** repository button (`https://github.com/lnsdeep/MrOffscreenMVP`).
6. **Implemented `web/` Module Map (Batches 3–5 `F4-S1`–`F4-S4` Complete + Discovery Polish)**:
   - `web/public/robots.txt`, `web/scripts/generate-seo-llms.mjs`, `web/scripts/sync-static.mjs`, & `web/index.html` — auto-generates compact `llms.txt` index + `17` focused `/llm/*.txt` files (`6` rank Top Meta files `meta-{epic,legend,mythic,honor,glory,all}.txt` + `11` lane/role counter files `counters-{exp,mid,roam,jungle,gold,tank,fighter,assassin,mage,marksman,support}.txt`), strict HTML `sitemap.xml`, Schema.org JSON-LD (`WebApplication` + `Dataset`), Open Graph/Twitter meta tags, and a build-time `#root` crawlable HTML snapshot in `dist/index.html` (for Google, Bing, Brave, DuckDuckGo, Perplexity, and Gemini).
   - `web/src/data/` — `types.ts`, `lanes.ts` (slug ↔ CMS ID `"1"`–`"5"` mapping + `LANE_ALIASES` / `normalizeLaneSlug`), and `loader.ts` (boot loader, lazy `loadHeroDetails`, `_score_group` lane/role tier scoring parity, memoized `getTierLookupMap`, Int16 + `*_observed_bits` + unclipped `slice_overrides` decoding, `getHeroImage` fallback chain).
   - `web/src/engine/` — `draftEngine.ts` (pure TS `DraftEngine` parity within `±0.0005`: `analyzeComposition`, `predictDraft` with `allyLanes`/`enemyLanes` overrides, `recommendPicks`, `O(133)` `recommendBans`, and `Official GMS` vs `Kit Model Est.` provenance).
   - `web/src/state/` — `persistence.ts` (`localStorage` context & draft sanitization with manifest validation, cross-slot/ban dedup & cap, non-null `fallback`, and draft slot/ban/swap helpers) and `router.ts` (hash routing `#/tier-list`, `#/draft`, `#/heroes`, `#/status`).
   - `web/src/components/` — `ContextBar.tsx` (`52px`/`56px` + `>= 768px` GitHub icon link), `BottomNav.tsx`, `GitHubIcon.tsx` (`GITHUB_REPO_URL` + Octocat SVG), `TierBadge.tsx`, `LaneIcon.tsx` (CDN + 5 inline `<svg>` fallbacks), `HeroAvatar.tsx` (SVG monogram fallback), `ProvenanceBadge.tsx` (`Official GMS` vs `Kit Model Est.`), `AddToDraftPopover.tsx` (Radix `Popover` with optional `alwaysShowLabel` / `buttonLabel`), and `HeroPickerDialog.tsx` (top-anchored `visualViewport`-aware `max-h-[92dvh]` mobile sheet / `560px` desktop `Radix Dialog`).
   - `web/src/views/` — `TierListView.tsx` (Tab 1 Meta Tier List with TanStack Table + 2-row mobile cards), `DraftView.tsx` (Tab 2 5v5 Draft Room with 10-slot flex board, rank-aware `6`/`8`/`10` Ban Tray, `aria-live` Win Probability Gauge, 4-way edge pills, comp warnings, and Counter-Picks / Ban Threats Advisor), `HeroesView.tsx` (Tab 3 `#/heroes` Hero & Matchup Explorer with 133-hero `squarehead`→`head` grid, `100dvh`/`92dvh` mobile detail sheet or `480px` desktop split pane, lazy `hero_details.min.json`, conditional combos, and Top 10 Counters/Countered-By/Synergies), and `StatusView.tsx` (Tab 4 `#/status` Data Freshness & Model Trust with season clock, CV metrics, manual Actions + **View on GitHub** links, and `grid-cols-1 sm:grid-cols-2` Bundle Integrity cards).
   - `web/src/__tests__/` — `loader.test.ts`, `tierList.test.tsx`, `draftEngine.test.ts`, `draftRoom.test.tsx`, `heroesExplorer.test.tsx`, and `statusView.test.tsx` (Vitest + Testing Library + jsdom).

### 5.5 Frontend Stack & Anti-Fragility Rules (`web/`)

To prevent fragile custom CSS, broken popups, and table/overflow regressions across **mobile-first (`360px`–`390px` primary)** and **desktop (`1280px+` progressive enhancement / bonus)** viewports, `web/` locks in a pre-built, battle-tested stack:

- **Core Build & Testing**: `react`, `react-dom`, `typescript`, `vite`, `vitest`, `@testing-library/react`, `jsdom`.
- **Styling & Deterministic Layout**: `tailwindcss` (`@tailwindcss/vite`) enforcing `overflow-x: hidden` (`scrollWidth <= clientWidth` at `360px`), `min-w-0`, `truncate`, `aspect-square`, `tabular-nums`, `>= 44×44px` touch targets, `dvh` sheet sizing (`max-h-[85dvh]`, `h-[100dvh]`/`max-h-[92dvh]`), and `<main>` bottom-nav clearance (`pb-[calc(72px+env(safe-area-inset-bottom))]` on `< 768px`).
- **Accessible Primitives (Zero Hand-Rolled Popups)**: `@radix-ui/react-dialog` (Hero Picker modal/bottom-sheet), `@radix-ui/react-tabs` (Navigation & Lane/Explorer tabs), `@radix-ui/react-popover` (mobile draft slot actions, `+Draft` menu), and `@radix-ui/react-tooltip` (portaled, viewport collision-aware, focus-trapped, Escape-handled).
- **Data Tables & Icons**: `@tanstack/react-table` for sortable Tier List desktop tables; `lucide-react` UI icons + 5 bundled inline `<svg>` lane fallbacks.
- **Native HTML Semantics & Resilience**: Prefer native `<select>` (Context Bar Rank/Timeframe, Role filter, Rank-Delta), `<button type="button">`, and `<table>` (`table-layout: fixed`) over custom JS dropdowns or nested clickable `<div>`s; persist active draft and rank/timeframe state via `localStorage` wrapped in `try/catch`.
- **Local Toolchain Prerequisite**: Python `.venv` is ready for Milestone 1 (`F1`–`F3`); **Node 20 LTS (`v20.9.0`, `npm 10.1.0`)** is verified at `C:\Program Files\nodejs\` for Milestone 2 (`F4`–`F5`, prepend to `$env:PATH` if omitted in agent shells).

---

## 6. Independent QA Release Gate Protocol

1. **No Push Without Gate**: Per `.agents/team/CHARTER.md` and `.agents/team/ROLES.md`, **Quality Assurance (`quality-assurance`)** holds an absolute release veto.
2. **Mandatory Verification Checklist** (before `QA_GATE.md` can be marked `APPROVED`):
   - `ruff check src tests` passes with 0 errors.
   - `pytest -v` passes all existing + new tests (covering `--force`, combo error surfacing, CV non-leakage, `0.0` synergy, `contest_rate` scaling, `_composition_score`, and `export-web`).
   - `mlbb-ds build && mlbb-ds analyze && mlbb-ds export-web` runs cleanly; `hero_combos` schema & `data/web/*.min.json` validate with 0 broken `assets/heroes/` paths and `< 200 KB` gzipped eager boot budget.
   - `web/` passes `npm run typecheck && npm test && npm run build` with `./` asset resolution and clean rendering across all 4 tabs on `360×800`, `390×844` (primary mobile-first), and `1280×800` (desktop bonus) viewports with zero console/404 errors.
   - `README.md`, `data/README.md`, and `AGENTS.md` are synced with all CLI, schema, and workflow changes.

---

## 7. Delivery Velocity & 5-Batch Plan

Execution is grouped into 5 sequential/parallel batches so specialist agents ship and verify cohesive slices without merge conflicts:

| Batch | Scope (Stories) | Primary Focus |
| :--- | :--- | :--- |
| **Batch 1** | `F1-S1`, `F1-S2`, `F2-S1`, `F2-S2`, `F2-S3`, `F3-S2` | Parallel backend foundation: collector `--force` + combo telemetry + bounded matchup concurrency, calibrated `contest_rate`, raw-only CV & `0.0` synergy fix, `DraftEngine` comp/flex-lane rules, and `<kind>.<ext>` doc alignment. |
| **Batch 2** | `F3-S1`, `F1-S3` | `mlbb-ds export-web` (`data/web/*.min.json` columnar integer-scaled `tier_lists` + diff-delta `slice_overrides` + observed bitsets `< 200 KB` gz), `weekly_refresh.yml` / `sync_images.yml` / `seasonal_static_sync.yml` (`repo-data-write` concurrency + `data_changed` output), and mobile-first (`360px`–`390px`) spec alignment. |
| **Batch 3** | `F4-S1`, `F4-S2` | *(Done — Approved in QA_GATE.md)* `web/` scaffold (Vite + React + TS + Tailwind + Radix + TanStack Table), single-row `360px` Context Bar, hash router (with preview placeholders on `#/draft`, `#/heroes`, `#/status`), and Tab 1 Meta Tier List (Match Presence, lane tabs, Rank Delta, `[+ Draft]` popover, 2-row mobile cards). |
| **Batch 4** | `F4-S3` | *(Done — Approved in QA_GATE.md)* Tab 2 5v5 Draft Room (stacked `6`/`10` Bans, flex-lane overrides, `localStorage` draft persistence), live Win Probability Gauge, Ban Priority Advisor, and Counter-Pick Recommender with Python parity tests (`±0.0005` vs unquantized Parquet). |
| **Batch 5** | `F4-S4`, `F5-S1`, `F5-S2` | *(Done — Approved in QA_GATE.md)* Tabs 3 & 4 (Hero Explorer with `squarehead`→`head` thumbnails + Data/Model Freshness), `deploy_pages.yml` (`workflow_call`) + `ci.yml` Node 20 checks, mobile-first UI/UX a11y audit (`360×800`, `390×844`, `1280×800`), and final independent QA Release Gate (`QA_GATE.md`). |


## Organic Search Static Pre-Rendering Contract (`2026-12-25`, Implemented & QA Approved)
- **Single-Artifact Dual-Mount (`base: "./"`)**: `web/scripts/generate-seo-llms.mjs` (`--inject-dist` / `--prerender`) emits **148 `HTTP 200` static directory HTML pages** in `web/dist/` (`/`, `/draft/`, `/heroes/`, `/tier-list/{exp,mid,roam,jungle,gold}-lane/`, `/tier-list/{epic,legend,mythic,honor,glory,all}/`, `/status/` (`noindex, follow`), and `/heroes/<slug>/` for all 133 heroes). Depth-aware relative rewriting + `<meta name="app-base">` keeps `/` and `/MrOffscreenMVP/` mounts identical.
- **Exact Parity & Domain Hygiene**:
  - `web_export.py::_format_skill_desc()` strips `<font>` markup and expands `<1005>`–`<1999>` tokens once at export time (`hero_details.min.json`: `85.81 KiB` gz, `0` raw tokens).
  - `generate-seo-llms.mjs::scoreLaneGroup()` matches `loader.ts::scoreTierGroup()` and `tier_list.py::_score_group` (`0.52/0.30/0.18` + second z-score + logistic transform, max err `<= 0.01`).
  - Matchup headlines read **`"glory:7"`**, include **`Official GMS` only**, split **Direct Lane Counters** vs **Teamwide Threats**, filter out double-Mid/Gold/Jungle synergies, and down-rank clipped low-pick outliers.
- **Client Routing (`router.ts` & `loader.ts`)**: `resolveAppBasePath()` reads `<meta name="app-base">`, `useAppRoute()` uses clean path routes with `history.pushState` / `popstate` and normalizes legacy `#/` hash URLs via `replaceState` while preserving `localStorage` draft state.

## Feature `F6` — 2-Source Reference Data & Wednesday Refresh (`2026-12-25`, Implemented & QA Verified)
- **Sources**: Strictly **1 official source** (dynamically derived `<cdn_base>/en_{equip,emblem,battle_skill}.json` + GMS `2672947` `Patch` notes) + **1 trusted 3rd-party source** (Fandom MLBB `api.php` for `Module:Equipment/data`, `Battle spells`, `Emblems`). Drops redundant `en_hero_list.json`, `en_skill.json`, and external GitHub repos.
- **Modules**: `src/mlbb_ds/scraper/reference.py` (`ReferenceCollector`, `revid`/`sha256` diff checks, soft-fail isolation, zero-request `recommendmasterplan` watcher, diff-only `assets/reference/{equip,emblems,spells}/`) + `src/mlbb_ds/dataset/reference_builder.py` (Lua/MediaWiki parsers, HTML/token cleaning, parent-boot inheritance & rename aliases, `data/processed/reference_freshness.json`).
- **Tables (`data/processed/*.{parquet,csv}`)**: `equipment` (`152` rows, `151/152` gold cost), `emblems` (`7`), `emblem_talents` (`26/26`), `battle_spells` (`12/12` cooldowns), `official_patches` (`4`).
- **Local Hero Asset Reconciliation**: `DatasetBuilder._build_static_tables()` indexes already-committed local `assets/heroes/<id>/<kind>.<ext>` files, restoring `squarehead` (`0 → 125`) and `portrait` (`17 → 134`) in `data/web/heroes.min.json` with zero downloads (`169,015 B` / `165.05 KB` gz boot `< 200 KB`).
- **Automation**: `.github/workflows/weekly_reference_sync.yml` runs every **Wednesday 02:00 UTC** (`cron: "0 2 * * 3"`), shares `repo-data-write` concurrency, writes freshness/gap metrics to `$GITHUB_STEP_SUMMARY`, and chains `deploy_pages.yml` on `data_changed == 'true'`.

## Feature `F7` — Hero Builds Sync & Official Reference Mapping (`2026-12-25`, `mlbbcore.com` Builds-Only)
- **Strict Scope**: Keeps official Moonton collectors and Fandom gap-fillers (`F6`) untouched; adds **1 single polite GET/week** to `https://mlbbcore.com/assets/data/gms-site/builds.json` (`--builds/--no-builds`, `include_builds` workflow input, `sha256`/`day` diff checks, soft-fail isolation).
- **Mapping & Audit**: `reference_builder.py` emits `hero_builds` (`2,934` rows across `133` heroes; `Dori` #134 tracked in `builds_missing_heroes`) and `build_item_mapping` (`57` unique items: `56/57` exact `equip_id`, `1` `hero_exclusive` Floryn passive `10001` `Lantern of Hope`, `11/11` `spell_id`, `7/7` `emblem_id`, `26/26` Fandom `talent_id` with `"weapons master"` → `"weapon master"` alias).
- **Lazy Web Contract & Credits**: `web_export.py` emits lazy `data/web/hero_builds.min.json` (`~44.5 KiB` gz, excluded from `165.12 KB` gz eager boot). `sync-static.mjs` stages referenced build icons → `web/public/assets/reference/`. `HeroBuildsSection.tsx` displays `MLBB Core (3rd-Party)` provenance badge + link + date, `StatusView.tsx` & `App.tsx` footer display Data Sources & Attribution for **Moonton**, **MLBB Wiki (Fandom)**, and **MLBB Core (`mlbbcore.com`)**.

## Feature `F8` — Cross-Lane Fuzzy Search, Draft Build Intelligence, Armory & Build Lab (`2026-12-25`)
- **Lazy Full Reference Catalog (`reference_catalog.min.json`)**: `web_export.py::_build_reference_catalog_payload()` exports ALL `152` equipment (with `built_from`/`builds_into` recipes), `7` Lv. 60 emblems, `26` talents, and `12` spells — excluded from eager boot (`165.19 KiB` gz `< 200 KiB`). `sync-static.mjs` stages all `171` official icons into `web/public/assets/reference/`.
- **Shared Modules**: `web/src/data/heroSearch.ts` (cross-lane bypass, acronym & Damerau-Levenshtein fuzzy matcher), `web/src/engine/buildStats.ts` (parses all 23 official stat patterns + static T1 talents, `40%`/`45%` CDR & `100%` Crit cap checks, `?h&l&s&e&t&i` shareable URL codec), `web/src/engine/counterItems.ts` (enemy-triggered `Lifebane`/anti-tank/magic/phys defense advisor).
- **New & Upgraded Views**: 5-tab nav (`Meta`, `Draft`, `Heroes`, `Armory`, `Trust`), `DraftSlotBuildPreview.tsx` (lazy Popover quick-build on mobile & desktop), Draft `Counter-Items` 3rd Advisor tab, expanded `HeroBuildsSection.tsx` (inline Spells, Emblem+Talent combos, `Show Item Details` toggle, `Customize in Build Lab →`), `ArmoryView.tsx` (`/armory/{items,spells,emblems}/`), and `BuildLabView.tsx` (`/build/?h&l&s&e&t&i`).
- **SEO & LLM Sync**: `generate-seo-llms.mjs` emits `20` split `/llm/*.txt` files (adds `equipment.txt`, `spells.txt`, `emblems.txt`), pre-renders `HTTP 200` static pages for `/armory/`, `/armory/{items,spells,emblems}/`, and `/build/`, and updates `sitemap.xml` (`19` Wave-1 hubs + quality-gated hero pages).

## Feature `F9` — Full 6-Item Builds + `flexItems` Situational Swaps (`mlbbhub.com`, `2026-12-26`)
- **Collector & Mapper**: `scraper/reference.py::sync_mlbbhub_full_builds()` extracts balanced-brace `currentPatch` + `builds[]` JSON from Next.js RSC payloads on `mlbbhub.com/heroes/<slug>` (`robots.txt: Allow: /`, avoiding `Disallow: /api/`, `max_concurrency=2`, `0.4s` pacing, soft-fail per hero). `reference_builder.py::_build_hero_full_builds_table()` normalizes `402` full 6-item builds (`134/134` heroes) into `data/processed/hero_full_builds.{parquet,csv}` (`0` unmapped talents/spells/emblems/equipment; `4` boot-blessing names tracked in `reference_freshness.json`).
- **Lazy Export & UI**: `web_export.py` appends additive `full_builds` inside lazy `data/web/hero_builds.min.json` (eager boot `165.19 KiB` gz `< 200 KiB`). `HeroBuildsSection.tsx` promotes full 6-item builds + `CORE` badges + `flexItems` (`replace_id` + `trigger` + Build Lab swap link) while retaining `mlbbcore` ranked WR%/Pick% cores cleanly in a collapsible secondary section. `BuildLabView.tsx` loads all 6 items in 1 tap.

## Feature `F14` — Merged Draft `Fight Plan` (`Focus` / `Avoid` / Per-Ally `Counter-Items`, `2026-12-26`)
- **Pure Client-Side Engine (`0` extra boot bytes)**: `web/src/engine/fightPlan.ts` (`buildFightPlan`, `classifyMatchupLabel`, `getMatchupLabelText`) computes strictly disjoint **Focus (Top 2–3, `> -0.3%`)** and **Avoid / Watch Out (Top 1–2, `<= -0.3%`)** targets for all picked Blue heroes from eager `matrices.min.json` (`Official GMS` observed bitset vs `Kit Model Est.`) + `heroes.min.json`, optionally enriched by lazy-loaded `hero_details.min.json` skill text (e.g., `% Max HP` shred vs high-HP frontline, cleanse/disengage, suppress/heavy CC), and delegates per-ally item swaps to `counterItems.ts::suggestBuildSwapsForAlly()`.
- **UI & Routing (`web/src/components/FightPlanPanel.tsx`, `DraftView.tsx`)**: Replaces the separate `Counter-Items` Advisor tab with merged **`Fight Plan`** (`Counter-Picks | Ban Threats | Fight Plan`) — no auto-switching, no `"Me"` pin mode, no Red-plan toggle. Displays a subtle hint line below the 10-slot board once 5v5 is locked (`5` Blue + `5` Red), makes every ally header and enemy target a real `<a href="${appBasePath}heroes/${slug}/">` link to full hero builds, and includes a collapsible `Team Counter-Item Checklist` with explicit `Buy on:` tags.

## Features `F15`–`F17` — `popular` Dataset, Top-Level Visual Build Lab & LLM Ecosystem (`2026-12-26`)
- **`F15` (`popular` Dataset & Armory Defaults)**: `reference_builder.py::build_popular_equipment_table()` emits `data/processed/popular.{parquet,csv}` (`152` rows, built inside `mlbb-ds build` with no model retrain) scoring `full_build_count + 0.25*flex_count + core_pick_sum` across `mlbbhub` + `mlbbcore`, flagging potions/`0g`/non-salable items with `is_special=True`. `web_export.py` enriches & sorts lazy `reference_catalog.min.json` (**`0` extra eager boot bytes**, `189,547 B` / `185.10 KiB` gz `< 200 KiB`). Shared `web/src/engine/equipmentFilter.ts` defaults both `ArmoryView` and `BuildLabView` slot pickers to `Completed` + `Popular` and sinks special items to the bottom of `Popular` and `Gold` sorts.
- **`F16` (Top-Level `Build` Tab, Visual Icon Pickers & Shareable URL Hardening)**: Promoted Custom Build Lab to its own 6th top-level nav tab (`Meta | Draft | Heroes | Build | Armory | Trust`; `grid-cols-6` mobile `60×60px`, compact `md` header with `118px` clearance at `768px`, icons shown `lg+`). Replaced all 5 text `<select>` dropdowns in `BuildLabView.tsx` with Radix `Dialog` icon pickers (`12/12` spells, `7/7` emblems, `26/26` talents). Verified hero base stats are absent across all raw/processed sources and skipped cleanly. Guarded `replaceState` until catalog finishes loading and added manual copy fallback for `?h&l&s&e&t&i`.
- **`F17` (LLM-First Knowledge Feeds & Citation Ecosystem)**: Expanded `web/public/robots.txt` for all major AI/search crawlers (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `ClaudeBot`, `Google-Extended`, etc.) and upgraded `generate-seo-llms.mjs` to emit `llms.txt` (`7.5 KiB`) + **`157` split `llm/*.txt` files** (adds `equipment-popular.txt`, `faq.txt`, `builds-index.txt`, and **`134` individual `llm/heroes/<slug>.txt` profiles**) carrying prominent citation & visit-website directives for **MLBB DraftIQ by MrOffscreenMVP**.

## Feature `F18` — 10/10 LLM Knowledge Ecosystem (`2026-12-26`)
- **Single-Source `:7` Window & True Freshness**: `generate-seo-llms.mjs` enforces `DEFAULT_LLM_TIMEFRAME = "7"` (`Past 7 days`, fallback `30 → 15 → 1`) across both LLM `.txt` feeds and all `154` pre-rendered HTML pages, reads true `rank_stats_snapshot_date`, `matchups_snapshot_date`, and official patch version (`2.2.38` / `mlbbhub 2.2.38a`) from `manifest.model_metrics.data_freshness` + `referenceCatalog` + `heroBuilds`, flags `< 0.5%` 7-day presence heroes (e.g., `Dori`) as low-sample, and dynamically replaces `133x133` with `${heroCount}x${heroCount}` in `index.html` JSON-LD.
- **Source & Generator Hygiene + Token Efficiency**: Added `normalize_reference_text()` in `reference_builder.py` (fixing `bv 1 seconds → by 1 second` and `Rapid Boots- Conceal → Rapid Boots - Conceal`) plus `cleanProse()`, `formatSkillMeta()`, `normalizeComboTitle()`, and `stripSharedBootPassive()` in `generate-seo-llms.mjs`, deduplicating 32× Roam + 24× Jungle passives (`equipment.txt`: `68.8 KB → 38.5 KB`), compacting `builds-index.txt` (`28.6 KB → 14.1 KB`), adding single-fetch `llm/meta-summary.txt` (`7.0 KB`, total `158` split files / `1,407 KiB`), trimming duplicate bottom citations, and adding `&l=<lane>` to all Build Lab deep links.
- **Automated Quality Gate**: `web/src/__tests__/llmQuality.test.ts` enforces `48%–52%` pick-weighted WR sanity on all `:7` rank slices, patch & window disclosure, zero regex defects (incl. `Active: Active:`, `CD: CD:`, HTML/tokens/typos), zero broken/orphaned links, token-size budgets, and `&l=` Build Lab URLs.
