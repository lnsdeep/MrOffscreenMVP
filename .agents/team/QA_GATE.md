# MrOffscreenMVP — Independent QA Release Gate (`QA_GATE.md`)

**Gate Authority**: Quality Assurance (`quality-assurance`) — Independent of Technical Architect and all delivery squads (`DE`, `DS`, `FE`).  
**Last Verified**: `2026-11-29T01:11:00+05:30` (`2026-11-28T19:41:00Z`)

---

## 1. Mandatory Push Gate Policy

> [!CAUTION]
> **NO code, workflow, or data change may be pushed to the repository without explicit QA `APPROVED` sign-off recorded in this file (`.agents/team/QA_GATE.md`).**
>
> - Quality Assurance operates independently of delivery leadership (`Technical Architect`) and implementation roles (`Data Engineer`, `Data Science Developer`, `Front-End Developer`) per `.agents/team/CHARTER.md` and `.agents/team/ROLES.md`.
> - Approvals are never granted on trust or assumption. Every sign-off requires independently executed checks and directly observed outputs.
> - Per the **BA + QA Documentation & Agent Context Continuity Gate**, every deliverable must keep human docs (`README.md`, `data/README.md`) and concise agent context `.md` files (`AGENTS.md`, `.agents/team/*.md`, `.agents/skills/mlbb-team/SKILL.md`) synchronized with the codebase before approval.
> - If any check fails or violates domain/data/documentation contracts, the gate status is `BLOCKED` and defects are returned to the owning role(s) with exact commands, file paths, and observed errors.

---

## 2. Baseline Readiness Sign-Off Ledger

| Scope | Target / Milestone | Verdict | Conditions & Transparent Notes |
| :--- | :--- | :---: | :--- |
| **8-Agent Team Initialization** | `.agents/team/{CHARTER,ROLES,ARCHITECTURE,UX_DESIGN,BACKLOG}.md`, `.agents/skills/mlbb-team/SKILL.md`, `AGENTS.md`, `README.md` | **APPROVED** | All 8 roles (`technical-architect`, `domain-expert`, `ui-ux-designer`, `business-analyst`, `quality-assurance`, `data-engineer`, `data-science-developer`, `frontend-developer`), reporting hierarchy (Architect top of delivery; QA independent push veto; BA + QA Doc Gate), **5 Features → 15 Stories → 49 Tasks**, and zero stale `7-agent`/`14 Stories`/`45 Tasks` references verified. |
| **`F4-S0` UI/UX Specification (`UX_DESIGN.md`) + Documentation/Context Continuity Audit** | `.agents/team/UX_DESIGN.md`, `.agents/team/ARCHITECTURE.md`, `.agents/team/BACKLOG.md`, `README.md`, `data/README.md`, `AGENTS.md`, `.agents/skills/mlbb-team/SKILL.md` | **APPROVED** | `ui-ux-designer` ↔ `domain-expert` → `technical-architect` feasibility loop (`APPROVED WITH CONTRACT UPDATES`, `2026-11-28`) verified across `UX_DESIGN.md` §5 and `ARCHITECTURE.md` §5 (`< 200 KB` gz boot, `counter_observed_bits`/`synergy_observed_bits`, Match Presence `pick_rate * 10`, `ally_lanes`/`enemy_lanes` flex parity, `6`/`10` bans, `combos.length > 0`, SVG fallbacks). `README.md` credits Google Antigravity, Gemini 4 Hydrogen, and all 8 agents; `data/README.md` & `AGENTS.md` accurately reflect `<kind>.<ext>` (`.png`/`.jpg`/`.webp`). Runtime browser verification of `web/` remains gated in `F5-S2`. |
| **Phase 1 & 2 Baseline Tool Confidence** | `src/mlbb_ds/`, `tests/`, `data/processed/`, `data/analytics/`, `assets/heroes/` | **APPROVED** | `ruff check src tests` (0 errors), `pytest -v` (23/23 passed), `mlbb-ds` CLI (`status`, `recommend`, `draft-eval`), `meta.json`, `model_metrics.json`, and 782/782 `hero_images.csv` files on disk verified. Tracked Phase 1/2 improvement gaps below are scoped in `F1`–`F3`. |
| **Batch 1 — Milestone 1A (`F1-S1`, `F1-S2`, `F2-S1`, `F2-S2`, `F2-S3`, `F3-S2`)** | `src/mlbb_ds/{cli,config,dataset/builder,scraper/collectors,analytics/{tier_list,matchup_model,draft_engine}}.py`, `tests/`, `data/{processed,analytics,README.md}`, `README.md`, `AGENTS.md`, `.agents/team/BACKLOG.md` | **APPROVED** | Independently verified: `ruff check src tests` (exit 0), `pytest -v` (`31/31` passed), `mlbb-ds build`/`analyze`/`status`/`draft-eval`/`recommend` verified, `tier_lists*` `contest_rate` `0.0` max diff across `13,740` rows (`pick_rate` slice sum `0.999983`–`1.000006`), `model_metrics.json` raw-only CV (`4398`/`1330` edges), `[-0.15, 0.15]` matrix bounds, `782/782` image files on disk, `0` stale `.png` doc matches, Forensic Auditor `CLEAN`, Challenger `CONFIRMED`, and BA + QA Doc Gate pass. |
| **Milestone 1B Remaining (`F1-S3`, `F3-S1`)** | `F1-S3` (`weekly_refresh.yml`, `repo-data-write` concurrency locks, `export-web` wiring — `Ready`), `F3-S1` (`web_export.py` & `data/web/*.min.json` — `Backlog`) | **PENDING** | 1 story `Ready` (`F1-S3`), 1 story `Backlog` (`F3-S1`). Not yet implemented; requires independent QA verification prior to any Batch 2 `git push`. |
| **Milestone 2 (`F4-S1..S4`, `F5`) Implementation** | `F4-S1..S4` (GitHub Pages SPA `web/`), `F5-S1` (`deploy_pages.yml`, `ci.yml` Node 20, pre-QA UX sign-off), `F5-S2` (End-to-End QA Gate) | **PENDING** | 6 stories `Backlog` (`F4-S1..S4`, `F5-S1..S2`). Not yet implemented; requires independent QA verification prior to any `git push`. |

---

## 3. Observed Verification Evidence (Current Audit — Batch 1)

### 3.1 Linting & Unit Tests
- `.\.venv\Scripts\ruff.exe check src tests` → **Exit 0**: `All checks passed!`
- `.\.venv\Scripts\pytest.exe -v` → **Exit 0**: `31 passed in 3.38s` (`tests/test_analytics.py`: 5, `tests/test_client_safety.py`: 4, `tests/test_collectors.py`: 13, `tests/test_dataset_builder.py`: 4, `tests/test_discovery.py`: 5).
- Parallel verification wave reports reviewed: Technical Reviewer (`APPROVE`), Adversarial Challenger (`CONFIRMED`, 0 blocking defects across collector/analytics/draft probes), Forensic Auditor (`CLEAN`, all 5 integrity checks passed).

### 3.2 CLI & Pipeline Smoke Checks
- `.\.venv\Scripts\mlbb-ds.exe sync-ranks --help` → **Exit 0**: confirms `--static-combos / --no-static-combos` (`[default: static-combos]`) and `--force`.
- `.\.venv\Scripts\mlbb-ds.exe sync-matchups --help` → **Exit 0**: confirms `--force`.
- `.\.venv\Scripts\mlbb-ds.exe status` → **Exit 0**:
  - Static hero details cached: `133`
  - Daily rank snapshots (`1`): `latest`
  - Season start: `2026-09-16T07:00:00+00:00` | Ranks: `['all', 'epic', 'glory', 'honor', 'legend', 'mythic']` | Windows: `['1', '3', '7', '15', '30']`
  - Processed (`data/processed/`):
    - `heroes.parquet`: `133 rows x 17 cols`
    - `hero_images.parquet`: `782 rows x 5 cols`
    - `hero_skills.parquet`: `622 rows x 8 cols`
    - `hero_relations.parquet`: `846 rows x 4 cols`
    - `hero_combos.parquet`: `0 rows x 5 cols` *(empty offline snapshot; ingestion verified via `test_dataset_builder_ingests_hero_combos`)*
    - `hero_rank_stats.parquet`: `3990 rows x 8 cols`
    - `hero_rank_subheroes.parquet`: `19950 rows x 11 cols`
    - `hero_matchups.parquet`: `2660 rows x 11 cols`
  - Analytics (`data/analytics/`):
    - `tier_lists.parquet`: `3990 rows x 20 cols`
    - `tier_lists_by_lane.parquet`: `4710 rows x 21 cols`
    - `tier_lists_by_role.parquet`: `5040 rows x 21 cols`
    - `counter_matrix_base.parquet`: `17556 rows x 8 cols`
    - `synergy_matrix_base.parquet`: `17556 rows x 8 cols`
- `.\.venv\Scripts\mlbb-ds.exe recommend --ally "Tigreal" --enemy "Miya" --lane gold --rank glory --days 7 --top 5` → **Exit 0**:
  - Top 5 returned: `Bruno` (`S`, Meta `80.8`, Counter `-0.34%`, Synergy `+1.36%`, Draft Win% `50.91%`), `Hanabi` (`S`, `73.1`, `48.57%`), `Natan` (`B`, `44.9`, `48.36%`), `Ixia` (`B`, `50.4`, `48.00%`), `Moskov` (`A`, `59.4`, `47.68%`).
- `.\.venv\Scripts\mlbb-ds.exe draft-eval --ally "Tigreal,Melissa,Valentina,Fanny,Terizla" --enemy "Miya,Estes,Eudora,Saber,Belerick" --rank glory --days 7` → **Exit 0**:
  - `Ally Win Prob : 21.19%` | `Enemy Win Prob: 78.81%` | `Breakdown : meta=-0.565, counter=-0.894, synergy=+0.105, comp=+0.040`.
- Isolated `mlbb-ds build --root <probe>` & `mlbb-ds analyze --root <probe>` verified deterministic (`EXIT=0`) in Reviewer probe with identical row counts and CV metrics.

### 3.3 Data, Assets & Model Contract Integrity
- **`data/processed/meta.json`**: Valid JSON. `last_updated_utc`: `2026-11-28T19:30:45.119406+00:00`, `season_start_time_ms`: `1789542000000` (`2026-09-16T07:00:00+00:00`), 6 ranks, 5 timeframes, 6 roles, 5 lanes, 8 table schemas matching `.parquet` dimensions.
- **`data/analytics/tier_lists*.parquet`**:
  - `tier_lists.parquet` (`3990` rows), `tier_lists_by_lane.parquet` (`4710` rows), `tier_lists_by_role.parquet` (`5040` rows): `contest_rate_max_diff = 0.0` vs `round(clip(pick_rate * 10.0 + ban_rate, 0.0, 1.0), 6)`.
  - `tier_lists.parquet` `pick_rate` slice sums: `min = 0.999983`, `max = 1.000006` (Match Presence `pick_rate * 10.0`: `9.9998`–`10.0001`).
- **`data/analytics/model_metrics.json`**: Valid JSON. `generated_at_utc`: `2026-11-28T19:30:55.508092+00:00`, `hero_count`: `133`, `total_directed_pairs`: `17556` (`133 × 132`):
  - `counter_model` (raw-only held-out CV, no mirrored/prior leakage): `observed_edges = 4398.0`, `val_rmse = 0.039507`, `val_mae = 0.030386`, `baseline_rmse = 0.035572`, `sign_accuracy = 0.7759`.
  - `synergy_model` (raw-only held-out CV, no mirrored/prior leakage): `observed_edges = 1330.0`, `val_rmse = 0.038583`, `val_mae = 0.031636`, `baseline_rmse = 0.055873`, `sign_accuracy = 0.6495`.
- **`counter_matrix_base.parquet` & `synergy_matrix_base.parquet`**:
  - `counter_matrix_base.parquet` (`17556` rows, `4398` `observed`): `counter_score` strictly in `[-0.098292, 0.150000]`.
  - `synergy_matrix_base.parquet` (`17556` rows, `2112` `observed` via symmetric `(i, j)`/`(j, i)` lookup): `synergy_score` strictly in `[-0.150000, 0.120345]`.
- **Assets & Image Manifest**:
  - `data/processed/hero_images.csv`: `782` rows, `exists_locally_true = 782`, `exists_on_disk = 782` (`0` missing files under `assets/heroes/`).
  - `assets/hero_image_gallery.md`: Present (`Test-Path == True`).

### 3.4 Documentation & Agent Context Continuity Audit
- **Asset Extension & Batch 1 Docs**:
  - `Select-String -Path data/README.md,AGENTS.md,README.md -Pattern '<kind>\.png|\{asset_kind\}\.png'` → **`0` matches**.
  - `data/README.md`, `README.md`, and `AGENTS.md` align with Batch 1 CLI (`--force`, `--static-combos/--no-static-combos`), Match Presence (`pick_rate * 10`), `contest_rate`, `[-0.15, 0.15]` clipping, `ally_lanes`/`enemy_lanes`, `<kind>.<ext>` assets, and `(Planned — F3-S1 / Batch 2)` scoping for `export-web` / `data/web/*.min.json`.
- **8-Agent & Backlog Count Consistency**:
  - Programmatic count of `.agents/team/BACKLOG.md` confirmed **5 Features (`F1`–`F5`)**, **15 Stories**, and **49 Tasks**; Batch 1 stories (`F1-S1`, `F1-S2`, `F2-S1`, `F2-S2`, `F2-S3`, `F3-S2`) transitioned to `Done` upon this `APPROVED` QA gate sign-off (`F4-S0` remains `In QA` pending `F5-S2`; `F1-S3` `Ready`; `F3-S1`, `F4-S1..S4`, `F5-S1..S2` `Backlog`).
- **BA + QA Documentation & Context Gate Enforcement**:
  - Confirmed BA review (`worker_ba_integration`) and independent QA verification (`reviewer_batch1` + `auditor_batch1` + `worker_qa_release`) pass without contradictions.

### 3.5 Tracked Remaining Scope (Batches 2–5, Non-Blocking for Batch 1)
1. **`hero_combos` Live Snapshot (`0` rows offline)**: Offline `data/raw/static/combos/` is empty (`0` rows in `data/processed/hero_combos.*`); ingestion logic is verified via `test_dataset_builder_ingests_hero_combos`. Live Moonton `--combos` fetch occurs on the next `sync-static --combos` / `sync-ranks --auto-static` run.
2. **Batch 2 (`F3-S1`, `F1-S3`) Pending**: `mlbb-ds export-web` (`data/web/*.min.json` + observed bitsets) and `weekly_refresh.yml` / `repo-data-write` concurrency locks remain `Backlog` / `Ready`.
3. **Batches 3–5 (`F4-S1..S4`, `F5-S1..S2`) Pending**: GitHub Pages SPA `web/`, `deploy_pages.yml`, Node 20 CI checks, and Playwright browser QA gate remain `Backlog`.

---

## 4. Documentation & Agent Context Gate Checklist (BA + QA Joint Gate)

**Enforced on EVERY story before marking `Done` or granting `QA_GATE.md = APPROVED` (Checked for Batch 1):**

- [x] **Human Documentation (`README.md`, `data/README.md`)**:
  - [x] All new, renamed, or removed CLI commands/flags (`--force`, `--static-combos/--no-static-combos`, and `export-web` marked `Planned — F3-S1 / Batch 2`) match `src/mlbb_ds/cli.py`.
  - [x] All GitHub Actions workflows (`.github/workflows/*.yml`: `ci.yml`, `daily_collect.yml`, `sync_images.yml`, `seasonal_static_sync.yml`), schedules, and manual inputs match actual files on disk (`weekly_refresh.yml` scoped in Batch 2 `F1-S3`).
  - [x] All processed (`data/processed/`), analytics (`data/analytics/`), and planned web (`data/web/*.min.json`, marked `Planned — F3-S1 / Batch 2`) tables, schemas, provenance bitsets, Match Presence (`pick_rate * 10`) semantics, and asset extension patterns (`<kind>.<ext>`) match observed outputs.
- [x] **Agent Context Continuity (`.md` Files)**:
  - [x] `AGENTS.md` reflects current project layout, 3-phase status, CLI/workflow contracts, and critical domain invariants so future coding sessions do not need to re-read the entire codebase.
  - [x] `.agents/team/ARCHITECTURE.md` matches implemented data contracts, planned web bundle schemas, workflow triggers/concurrency, and frontend architecture.
  - [x] `.agents/team/UX_DESIGN.md` matches planned routes, filters, accessibility behavior, fallbacks, and Architect feasibility sign-off (`F4-S0`).
  - [x] `.agents/team/BACKLOG.md` story/task statuses (`5 Features, 15 Stories, 49 Tasks`; Batch 1 stories `Done`) and counts are accurate.
  - [x] `.agents/skills/mlbb-team/SKILL.md`, `CHARTER.md`, and `ROLES.md` remain synchronized.
- [x] **BA + QA Dual Sign-Off**:
  - [x] Business Analyst confirmed deliverable docs meet story Acceptance Criteria and Context Continuity Principle (`worker_ba_integration`).
  - [x] Quality Assurance independently cross-checked doc claims against actual tool outputs, schemas, and files on disk (zero stale counts, zero hardcoded `.png` assumptions, zero unverified claims).

---

## 5. Technical Release Gate Checklist (Batch 1 Verified; Batches 2–5 Pending)

> [!IMPORTANT]
> **Local Toolchain Prerequisite (Batch 3–5 / `F4`–`F5`)**: **Node 20 LTS + `npm`** must be installed locally before running `web/` builds, typechecks, Vitest parity suites, or Vite dev/preview verification. Python `.venv` + `playwright` are already available in the workspace for automated browser QA.

Before **any** commit/push for Milestone 1 (`F1`–`F3`) or Milestone 2 (`F4-S1..S4`, `F5`), `quality-assurance` must independently verify and record passing evidence for every applicable item below (alongside Section 4):

- [x] **Code Quality & Python Tests (Batch 1 Verified; `export-web` Pending Batch 2)**: `.\.venv\Scripts\ruff.exe check src tests` exits `0` and `.\.venv\Scripts\pytest.exe -v` passes all `31/31` tests (`--force`, combo error telemetry, bounded matchup concurrency, `hero_combos` ingestion, `contest_rate` 10× pick scaling, raw-only CV split, outlier clipping `[-0.15, 0.15]`, `0.0` synergy handling, `_composition_score` rules + `ally_lanes`/`enemy_lanes`; `export-web` determinism + bitsets pending `F3-S1` / Batch 2).
- [x] **Pipeline & Analytics Integrity (Batch 1 Verified; `data/web/` Bundle Pending Batch 2)**: `mlbb-ds build`, `mlbb-ds analyze`, `mlbb-ds status`, `mlbb-ds draft-eval`, and `mlbb-ds recommend` succeed cleanly; `model_metrics.json` reflects non-leaked raw CV metrics (`4398`/`1330` edges); matrix values are bounded within `[-0.15, 0.15]`; `contest_rate` matches `round(clip(pick_rate * 10 + ban_rate, 0, 1), 6)` (`0.0` max diff); `782/782` `hero_images.csv` files exist on disk (`export-web` `< 200 KB` gz bundle, Int16 dequantization, and bitset round-trip pending `F3-S1` / Batch 2).
- [ ] **Frontend Build, Parity & UX Sign-Off (`web/`)** *(Pending — Batches 3–5 / `F4`–`F5`)*: `npm run typecheck`, `npm test` (TS ↔ Python `DraftEngine` parity within `±0.0002`, including flex `allyLanes`/`enemyLanes`), and `npm run build` exit `0`; `ui-ux-designer` pre-gate UX/a11y sign-off (`F5-S1-T5`) recorded; `web/dist/` uses `./` relative base paths.
- [ ] **Automated Headless Playwright Browser & Zero-Overlap UI Gate (`F4` / `F5` / Batch 3–5)** *(Pending — Batches 3–5)*: Using `.venv` Playwright against built `web/dist/` served at both root (`/`) and GitHub Pages subpath (`/MrOffscreenMVP/`), verify across `#/tier-list`, `#/draft`, `#/heroes`, and `#/status` at **mobile (`375×812`)** and **desktop (`1280×800`)** viewports:
  - [ ] `0` `console.error`, `0` `pageerror`, and `0` HTTP `404` / failed network responses.
  - [ ] All rendered `<img>` elements report `naturalWidth > 0`, plus offline/broken-asset SVG/monogram fallback tests pass cleanly.
  - [ ] Zero horizontal overflow (`document.documentElement.scrollWidth <= document.documentElement.clientWidth`) across every route and viewport.
  - [ ] Automated bounding-rect geometry audit confirms zero overlapping text nodes or interactive controls.
  - [ ] Mobile (`375×812`) interactive touch targets meet `>= 44×44px` minimum hit area.
  - [ ] Interactive click flows and modal/drawer open + close (`Escape` key dismissal and focus restoration to trigger) work as specified, and `combos.length > 0` conditional rendering is verified.
  - [ ] Network trace confirms `hero_details.min.json` is lazy-loaded only on hero detail inspection (not on initial boot).
  - [ ] TS ↔ Python `DraftEngine` numerical parity within `±0.0002` is confirmed via `npm test` / cross-runtime fixture checks.
- [ ] **Workflow & GitHub Pages Automation** *(Pending — Batch 2 `F1-S3` & Batch 5 `F5-S1`)*: All `.github/workflows/*.yml` files (`ci.yml`, `weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`, `deploy_pages.yml`) parse as valid YAML, enforce `concurrency` locks (`repo-data-write` / `pages`), wire `workflow_call` for `GITHUB_TOKEN` bot commits, and use least-privilege permissions.
- [x] **Final QA Sign-Off (Batch 1 Approved; Subsequent Batches Require New Sign-Off)**: `QA_GATE.md` updated with timestamped command outputs, Section 4 Documentation & Agent Context Gate confirmation, and explicit `APPROVED` verdict for Batch 1 prior to `git push`.
