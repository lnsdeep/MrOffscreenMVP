# MrOffscreenMVP — Independent QA Release Gate (`QA_GATE.md`)

**Gate Authority**: Quality Assurance (`quality-assurance`) — Independent of Technical Architect and all delivery squads (`DE`, `DS`, `FE`).  
**Last Verified**: `2026-11-29T12:05:03+05:30` (`2026-11-29T06:35:03Z`)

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
| **Batch 2 — Milestone 1B (`F3-S1`, `F1-S3`, Mobile-First UX/Arch/Backlog Alignment)** | `src/mlbb_ds/{analytics/web_export,cli,config}.py`, `data/web/*.min.json`, `.github/workflows/{weekly_refresh,sync_images,seasonal_static_sync}.yml`, `tests/test_{web_export,workflows}.py`, `README.md`, `data/README.md`, `AGENTS.md`, `.agents/team/{UX_DESIGN,ARCHITECTURE,BACKLOG}.md` | **APPROVED** | Independently verified: `ruff check src tests` (exit 0), `pytest -v` (`43/43` passed), `node -v` (`v20.9.0`) / `npm -v` (`10.1.0`), `boot_gzip_bytes = 164,859 B` (`161.00 KiB` `< 200 KiB`), 6-slice stress `< 200 KiB` (`test_six_slice_hero_matchups_budget_stress`), Int16 parity `max_err = 0.000050`, `0` bitset mismatches, `524/524` images on disk, `daily_collect.yml` removed, `weekly_refresh.yml` + `repo-data-write` concurrency + `workflow_call` prep (`outputs.data_changed`), BA + QA Doc Gate pass (`0` stale active refs; mobile-first `360px`–`390px` aligned), Wave 2 Reviewer `APPROVE`, Challenger `CONFIRMED`, and Forensic Auditor `CLEAN`. |
| **Milestone 2 (`F4-S1..S4`, `F5`) Implementation** | `F4-S1..S4` (GitHub Pages SPA `web/`), `F5-S1` (`deploy_pages.yml`, `ci.yml` Node 20, pre-QA UX sign-off), `F5-S2` (End-to-End QA Gate) | **PENDING** | 6 stories `Backlog` (`F4-S1..S4`, `F5-S1..S2`; `F4-S0` remains `In QA` pending `F5-S2`). Node `v20.9.0` / `npm 10.1.0` verified at `C:\Program Files\nodejs\` (prepend to `$env:PATH` in shell). Requires independent QA verification prior to any Milestone 2 `git push`. |

---

## 3. Observed Verification Evidence (Current Audit — Batch 2)

### 3.1 Linting, Unit Tests & Local Toolchain
- `.\.venv\Scripts\ruff.exe check src tests` → **Exit 0**: `All checks passed!`
- `.\.venv\Scripts\pytest.exe -v` → **Exit 0**: **`43 passed in 6.89s`** (`tests/test_analytics.py`: 5, `tests/test_client_safety.py`: 4, `tests/test_collectors.py`: 13, `tests/test_dataset_builder.py`: 4, `tests/test_discovery.py`: 5, `tests/test_web_export.py`: 4 including `test_six_slice_hero_matchups_budget_stress`, `tests/test_workflows.py`: 8 including native boolean defaults & empty matchup input guards).
- `$env:PATH = "C:\Program Files\nodejs;$env:PATH"; node -v; npm -v` → **Exit 0**: **`v20.9.0`** and **`10.1.0`** (Node 20 LTS ready for Batches 3–5).
- Parallel verification wave reports reviewed: Wave 2 Technical Reviewer (`APPROVE`), Adversarial Challenger (`CONFIRMED`), Forensic Auditor (`CLEAN`, Checks 1–5 passed).

### 3.2 Compact Web Bundle & CLI Smoke Checks (`F3-S1`)
- `.\.venv\Scripts\mlbb-ds.exe --help` / `export-web --help` / `analyze --help` → **Exit 0** (`analyze` defaults to `--export-web`).
- **Committed `data/web/*.min.json` Sizes (`gzip -9`, `mtime=0`) & SHA-256 Parity**:
  - `manifest.min.json`: `2,294` B raw, `1,017` B gz (`sha256: 4a995d8ea6d8...`)
  - `heroes.min.json`: `70,698` B raw, `9,197` B gz (`sha256: 2baa8edde56d...`, `133` heroes, `524/524` `local_path` image entries verified on disk, `0` missing)
  - `tier_lists.min.json`: `123,594` B raw, **`45,055` B gz** (`sha256: eb6bd7a206b7...`, strictly `['pick_scale', 'rate_scale', 'score_scale', 'slices']`, `30` slices; `lane_tiers`/`role_tiers` omitted so `web/` computes lane/role tiers client-side via `_score_group` parity)
  - `matrices.min.json`: `337,048` B raw, `109,590` B gz (`sha256: d533011ae461...`)
  - `hero_details.min.json`: `468,205` B raw, `92,438` B gz (`sha256: 55cb4dfd94e8...`, lazy-loaded)
  - **Eager Boot Total**: `533,634` B raw, **`164,859` B gz (`161.00 KiB`)**, matching `manifest["boot_gzip_bytes"] == 164859` (`< 204,800` B); 6-slice `hero_matchups` stress verified `< 200 KiB` (`192,163` B gz in isolated Challenger probe & `test_six_slice_hero_matchups_budget_stress`).
- **Matrix Quantization, Bitset & Schema Parity**:
  - `manifest.min.json` `lanes` keys are strictly `['1', '2', '3', '4', '5']` (numeric CMS IDs).
  - `counter_matrix_base.parquet` (`17,556` pairs): Int16 `max_c_err = 0.000050` (`<= 0.0001`), `c_bit_mismatch = 0 / 17,556`.
  - `synergy_matrix_base.parquet` (`17,556` pairs): Int16 `max_s_err = 0.000050` (`<= 0.0001`), `s_bit_mismatch = 0 / 17,556`.
  - Client-side `_score_group` reconstruction from quantized `tier_lists.min.json` `slices` exhibits at most `±0.18` `meta_score` delta (`<= 0.20`) vs unquantized `tier_lists_by_{lane,role}.parquet` (and `0.0` exact match on quantized inputs).
- *(Batch 1 baseline checks preserved: `meta.json` season `2026-09-16T07:00:00+00:00`, `contest_rate` `0.0` max diff across `13,740` rows, raw-only CV `4398`/`1330` edges, `[-0.15, 0.15]` matrix bounds, `782/782` `hero_images.csv` files on disk.)*

### 3.3 Refresh Workflows & Concurrency Verification (`F1-S3`)
- `.github/workflows/daily_collect.yml` removed (`D .github/workflows/daily_collect.yml`).
- `.github/workflows/{ci,weekly_refresh,sync_images,seasonal_static_sync}.yml` all parse cleanly via `yaml.safe_load`.
- `weekly_refresh.yml`: weekly cron (`30 1 * * 0`), all 9 `workflow_dispatch` inputs (`ranks`, `days`, `auto_static`, `sync_combos`, `sync_matchups`, `matchup_ranks`, `matchup_days`, `sync_images`, `force_refresh`) with native YAML booleans (`9/9` across all workflows), and `${RANKS:-glory,honor,mythic}` / `${DAYS:-7,30}` empty-input guards.
- `weekly_refresh.yml`, `sync_images.yml`, and `seasonal_static_sync.yml` all share `concurrency: { group: repo-data-write, cancel-in-progress: false }`, `permissions: { contents: write }`, execute `mlbb-ds build`, `mlbb-ds analyze`, and `mlbb-ds export-web`, and expose `outputs.data_changed` for Batch 5 `workflow_call` chaining.

### 3.4 Documentation & Agent Context Continuity Audit
- Stale active reference check across `README.md`, `data/README.md`, `AGENTS.md`, `.agents/team/{UX_DESIGN,ARCHITECTURE,BACKLOG}.md` confirmed **`0`** active references to `lane_tiers`, `role_tiers`, `198,340`, `198340`, or `{asset_kind}.png` (and only historical Batch 1/2 audit-history mentions of `daily_collect.yml` and `<kind>.png` in `ARCHITECTURE.md` §2/§5).
- Mobile-first (`360px`–`390px` primary viewport, `1280px+` desktop bonus) specs and `manifest.lanes` (`"1"`–`"5"`) contracts are synchronized across all 6 files.
- `.agents/team/BACKLOG.md` preserves exact inventory **5 Features (`F1`–`F5`), 15 Stories, 49 Tasks**, with Batch 1 (`F1-S1`, `F1-S2`, `F2-S1..S3`, `F3-S2`) and Batch 2 (`F3-S1`, `F1-S3`) stories at `Done` (`F4-S0` remains `In QA` pending `F5-S2`; `F4-S1..S4`, `F5-S1..S2` remain `Backlog`).

### 3.5 Tracked Remaining Scope (Batches 3–5, Non-Blocking for Batch 2)
1. **`hero_combos` Live Snapshot (`0` rows offline)**: Offline `data/raw/static/combos/` is empty (`0` rows in `data/processed/hero_combos.*`); ingestion logic is verified via `test_dataset_builder_ingests_hero_combos`. Live Moonton `--combos` fetch occurs on the next `sync-static --combos` / `sync-ranks --auto-static` run.
2. **Batches 3–5 (`F4-S1..S4`, `F5-S1..S2`) Pending**: Mobile-first (`360px`–`390px`) GitHub Pages SPA `web/`, `deploy_pages.yml` (`workflow_call` wiring), Node 20 CI checks, and Playwright browser QA gate remain `Backlog`.

---

## 4. Documentation & Agent Context Gate Checklist (BA + QA Joint Gate)

**Enforced on EVERY story before marking `Done` or granting `QA_GATE.md = APPROVED` (Checked for Batch 2):**

- [x] **Human Documentation (`README.md`, `data/README.md`)**:
  - [x] All new, renamed, or removed CLI commands/flags (`export-web`, `analyze --export-web/--no-export-web`, `--force`, `--static-combos/--no-static-combos`) match `src/mlbb_ds/cli.py`.
  - [x] All GitHub Actions workflows (`.github/workflows/*.yml`: `ci.yml`, `weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`; `daily_collect.yml` removed), schedules, and manual inputs match actual files on disk (`deploy_pages.yml` scoped in Batch 5 `F5-S1`).
  - [x] All processed (`data/processed/`), analytics (`data/analytics/`), and compact web (`data/web/*.min.json`: `slices`-only `tier_lists.min.json`, `lanes` `"1"`–`"5"`, `counter_observed_bits`/`synergy_observed_bits`) schemas, Match Presence (`pick_rate * 10`) semantics, and asset extension patterns (`<kind>.<ext>`) match observed outputs.
- [x] **Agent Context Continuity (`.md` Files)**:
  - [x] `AGENTS.md` reflects current project layout, 3-phase status, CLI/workflow contracts, Node 20 LTS readiness, mobile-first (`360px`–`390px`) framing, and critical domain invariants.
  - [x] `.agents/team/ARCHITECTURE.md` matches implemented data contracts, web bundle schemas, workflow triggers/concurrency, and mobile-first frontend stack/architecture.
  - [x] `.agents/team/UX_DESIGN.md` matches mobile-first (`360px`–`390px`) routes, filters, accessibility behavior, fallbacks, `lanes` `"1"`–`"5"` slug mapping, and Architect feasibility sign-off (`F4-S0`).
  - [x] `.agents/team/BACKLOG.md` story/task statuses (`5 Features, 15 Stories, 49 Tasks`; Batch 1 & Batch 2 stories `Done`) and counts are accurate.
  - [x] `.agents/skills/mlbb-team/SKILL.md`, `CHARTER.md`, and `ROLES.md` remain synchronized.
- [x] **BA + QA Dual Sign-Off**:
  - [x] Business Analyst confirmed deliverable docs meet story Acceptance Criteria and Context Continuity Principle.
  - [x] Quality Assurance independently cross-checked doc claims against actual tool outputs, schemas, and files on disk (zero stale counts, zero active hardcoded `.png` assumptions, zero unverified claims).

---

## 5. Technical Release Gate Checklist (Batches 1–2 Verified; Batches 3–5 Pending)

> [!IMPORTANT]
> **Local Toolchain Prerequisite (Batch 3–5 / `F4`–`F5`)**: **Node 20 LTS (`v20.9.0`, `npm 10.1.0`)** is verified at `C:\Program Files\nodejs\` (prepend to `$env:PATH` if missing in agent shells) for `web/` builds, typechecks, Vitest parity suites, and Vite dev/preview verification. Python `.venv` + `playwright` are available in the workspace for automated browser QA.

Before **any** commit/push for Milestone 1 (`F1`–`F3`) or Milestone 2 (`F4-S1..S4`, `F5`), `quality-assurance` must independently verify and record passing evidence for every applicable item below (alongside Section 4):

- [x] **Code Quality & Python Tests (Batches 1–2 Verified)**: `.\.venv\Scripts\ruff.exe check src tests` exits `0` and `.\.venv\Scripts\pytest.exe -v` passes all `43/43` tests (`--force`, combo error telemetry, bounded matchup concurrency, `hero_combos` ingestion, `contest_rate` 10× pick scaling, raw-only CV split, outlier clipping `[-0.15, 0.15]`, `0.0` synergy handling, `_composition_score` rules + `ally_lanes`/`enemy_lanes`, `export-web` determinism/bitsets/6-slice stress, and `.github/workflows/` YAML & guard checks).
- [x] **Pipeline, Analytics & Web Bundle Integrity (Batches 1–2 Verified)**: `mlbb-ds build`, `mlbb-ds analyze`, `mlbb-ds export-web`, `mlbb-ds status`, `mlbb-ds draft-eval`, and `mlbb-ds recommend` succeed cleanly; `model_metrics.json` reflects non-leaked raw CV metrics (`4398`/`1330` edges); matrix values are bounded within `[-0.15, 0.15]`; `contest_rate` matches `round(clip(pick_rate * 10 + ban_rate, 0, 1), 6)` (`0.0` max diff); `data/web/*.min.json` eager boot is `164,859 B` gz (`< 200 KiB`, 6-slice stress `< 200 KiB`), Int16 dequantization `max_err = 0.000050 <= 0.0001`, `0` bitset mismatches across `17,556 × 2` pairs, `524/524` `heroes.min.json` and `782/782` `hero_images.csv` files exist on disk.
- [ ] **Frontend Build, Parity & UX Sign-Off (`web/`)** *(Pending — Batches 3–5 / `F4`–`F5`)*: `npm run typecheck`, `npm test` (TS ↔ Python `DraftEngine` parity within `±0.0005` vs unquantized Parquet / exact on quantized inputs, including flex `allyLanes`/`enemyLanes`; `F4-S2` client-side `_score_group` lane/role parity exact on quantized `tier_lists.min.json` inputs and within `±0.20` `meta_score` tolerance vs unquantized Parquet), and `npm run build` exit `0`; `ui-ux-designer` pre-gate UX/a11y sign-off (`F5-S1-T5`) recorded; `web/dist/` uses `./` relative base paths.
- [ ] **Automated Headless Playwright Browser & Zero-Overlap UI Gate (`F4` / `F5` / Batch 3–5)** *(Pending — Batches 3–5)*: Using `.venv` Playwright against built `web/dist/` served at both root (`/`) and GitHub Pages subpath (`/MrOffscreenMVP/`), verify across `#/tier-list`, `#/draft`, `#/heroes`, and `#/status` at **mobile-first (`360×800` primary min-width and `390×844` standard phone) plus desktop (`1280×800` progressive enhancement)** viewports:
  - [ ] `0` `console.error`, `0` `pageerror`, and `0` HTTP `404` / failed network responses.
  - [ ] All rendered `<img>` elements report `naturalWidth > 0`, plus offline/broken-asset SVG/monogram fallback tests pass cleanly.
  - [ ] Zero horizontal overflow (`document.documentElement.scrollWidth <= document.documentElement.clientWidth`) across every route and viewport.
  - [ ] Automated bounding-rect geometry audit confirms zero overlapping text nodes or interactive controls.
  - [ ] Mobile (`360×800` & `390×844`) interactive touch targets meet `>= 44×44px` minimum hit area.
  - [ ] Interactive click flows and modal/drawer open + close (`Escape` key dismissal and focus restoration to trigger) work as specified, and `combos.length > 0` conditional rendering is verified.
  - [ ] Network trace confirms `hero_details.min.json` is lazy-loaded only on hero detail inspection (not on initial boot).
  - [ ] TS ↔ Python `DraftEngine` numerical parity within `±0.0005` is confirmed via `npm test` / cross-runtime fixture checks.
- [ ] **Workflow & GitHub Pages Automation** *(Batch 2 `F1-S3` Verified; Batch 5 `F5-S1` Pending)*: Batch 2 refresh workflows (`weekly_refresh.yml` replacing `daily_collect.yml`, `sync_images.yml`, `seasonal_static_sync.yml`, `ci.yml`) parse as valid YAML, enforce `repo-data-write` concurrency locks, wire `build`/`analyze`/`export-web`, expose `outputs.data_changed`, and use least-privilege permissions. *(Pending Batch 5 `F5-S1`: `deploy_pages.yml`, `workflow_call` chaining attachment, and Node 20 checks in `ci.yml`.)*
- [x] **Final QA Sign-Off (Batches 1–2 Approved; Subsequent Batches Require New Sign-Off)**: `QA_GATE.md` updated with timestamped command outputs, Section 4 Documentation & Agent Context Gate confirmation, and explicit `APPROVED` verdict for Batch 2 prior to `git push`.
