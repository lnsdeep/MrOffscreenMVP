# MrOffscreenMVP — Independent QA Release Gate (`QA_GATE.md`)

**Gate Authority**: Quality Assurance (`quality-assurance`) — Independent of Technical Architect and all delivery squads (`DE`, `DS`, `FE`).  
**Last Verified**: `2026-11-29T18:27:00+05:30` (`2026-11-29T12:57:00Z`)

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
| **Batch 3 — Milestone 2A (`F4-S1`, `F4-S2`)** | `web/` (`package.json`, `vite.config.ts`, `scripts/sync-static.mjs`, `src/{App,main}.tsx`, `src/data/`, `src/state/`, `src/components/`, `src/views/{TierListView,PlaceholderViews}.tsx`, `src/__tests__/`), `.gitignore`, `README.md`, `data/README.md`, `AGENTS.md`, `.agents/team/{ARCHITECTURE,UX_DESIGN,BACKLOG}.md` | **APPROVED** | Independently verified: `web/` `npm run typecheck` (exit 0), `npm test` (`15/15` Vitest incl. `_score_group` real-CSV parity & Int16/bitset checks), `npm run build` (exit 0; `./` relative paths; `782` assets + `5 *.min.json` staged), `ruff check src tests` (exit 0), `pytest -v` (`43/43` passed). Headless Chromium Playwright verified **`56/56`** `(mount × viewport × route)` cells across `/` and `/MrOffscreenMVP/` at `360×800`..`430×932` & `1280×800` (`0` overflow, `52px`/`56px` Context Bar, `0` overlapping controls, `0` mobile touch targets `< 44×44px`, `0` broken imgs across `1,932` renders, `0` console/page/404 errors, `0` `hero_details.min.json` eager fetches), `360×800` `Open Draft →` `86.64×44px` + `Escape` focus restore + `"Popol and Kupa"` truncation + `localStorage` persistence, `1280×800` CSV parity/filters/sort/Rank Delta, offline `133/133` SVG monograms & `6/6` lane SVGs, `.gitignore` hygiene, and BA+QA Doc Gate (`5/15/49` preserved). |
| **Batches 4–5 (`F4-S3`, `F4-S4`, `F5-S1`, `F5-S2`)** | `web/src/engine/draftEngine.ts`, full `#/draft` (`F4-S3`), `#/heroes` & `#/status` (`F4-S4`), `.github/workflows/{deploy_pages,ci}.yml`, `ui-ux-designer` pre-QA UX sign-off (`F5-S1`), end-to-end Playwright release gate (`F5-S2`; `F4-S0` closes in `F5-S2`) | **PENDING** | 4 remaining implementation/release stories `Backlog` (`F4-S3`, `F4-S4`, `F5-S1`, `F5-S2`; `F4-S0` remains `In QA` pending `F5-S2`). Requires independent QA verification prior to any Batch 4 or Batch 5 `git push`. |

---

## 3. Observed Verification Evidence (Current Audit — Batch 3)

### 3.1 Build, Unit Tests, Python Regression & Local Toolchain
- `$env:PATH = "C:\Program Files\nodejs;$env:PATH"; node -v; npm -v` → **Exit 0**: **`v20.9.0`** and **`10.1.0`**.
- `web/`:
  - `npm run typecheck` (`tsc --noEmit`) → **Exit 0**.
  - `npm test` (`vitest run`) → **Exit 0**: **`2` files, `15 passed (15)`** (`src/__tests__/loader.test.ts`: `6` tests including real-CSV `_score_group` lane/role parity within `<= 0.20` `meta_score` & Int16/bitset decoding; `src/__tests__/tierList.test.tsx`: `9` tests including `glory 7d` top 5 Match Presence/Contest, lane/Rank Delta, empty/reset, `[+ Draft]` `Open Draft →` `min-h-[44px]`, and `persistence.ts` malformed payload sanitization).
  - `npm run build` (`node scripts/sync-static.mjs && tsc --noEmit && vite build`) → **Exit 0**: staged `5 *.min.json` + `782` hero assets → `web/public/`, built `dist/index.html` (`0.63 kB`), `dist/assets/index-CrSv_69g.css` (`24.46 kB` / `5.75 kB` gz), `dist/assets/index-C75dCHSD.js` (`342.36 kB` / `106.35 kB` gz); `web/dist/index.html` uses relative `./assets/index-C75dCHSD.js` & `./assets/index-CrSv_69g.css` paths.
- Repo root:
  - `.\.venv\Scripts\ruff.exe check src tests` → **Exit 0**: `All checks passed!`
  - `.\.venv\Scripts\pytest.exe -v` → **Exit 0**: **`43 passed in 7.80s`** (`test_analytics`: 5, `test_client_safety`: 4, `test_collectors`: 13, `test_dataset_builder`: 4, `test_discovery`: 5, `test_web_export`: 4, `test_workflows`: 8).
- `data/web/*.min.json` eager boot integrity re-verified: `manifest.min.json` (`1,017` B gz) + `heroes.min.json` (`9,197` B gz) + `tier_lists.min.json` (`45,055` B gz) + `matrices.min.json` (`109,590` B gz) = **`164,859 B` gz (`161.00 KiB` `< 200 KiB`)**, `hero_count = 133`, `lanes` keys `['1', '2', '3', '4', '5']`.

### 3.2 Independent Headless Playwright Verification (`web/dist/`)
- **56-Cell Matrix (`2` mounts: `/` & `/MrOffscreenMVP/` × `7` viewports: `360×800`, `375×812`, `390×844`, `393×852`, `412×915`, `430×932`, `1280×800` × `4` routes: `#/tier-list`, `#/draft`, `#/heroes`, `#/status`)**:
  - **`56/56` PASSED** (`0` failures).
  - `0` horizontal overflow (`scrollWidth <= clientWidth`), `headerHeight` = `52px` on all 6 mobile viewports and `56px` on `1280×800`.
  - `0` mobile touch targets `< 44×44px`, `0` overlapping interactive controls, `0` bottom-nav obscuration.
  - `0` broken images across **`1,932`** visible `<img>` checks (after scroll), `0` `console.error`, `0` `pageerror`, `0` local HTTP `>= 400`/`404` responses, and **`0` `hero_details.min.json` requests** on boot or tab navigation.
- **Focused `360×800` Geometry, Fallbacks & Persistence (`/MrOffscreenMVP/#/tier-list`)**:
  - `133/133` hero avatars loaded (`0` broken), including Obsidia `./assets/heroes/130/head.png` (`128×128`) & Marcel `./assets/heroes/132/head.png` (`128×128`) `head` fallbacks.
  - `AddToDraftPopover` (`Add Masha to draft` → `Blue Pick (Ally)`): `Open Draft →` box `86.64×44px` (`left: 228, right: 315`), popover `224×283px` (`left: 113, right: 337`), `popoverOverflow: false`, `docOverflow: false`.
  - `Escape` key closes popover (`popoverClosed: true`) and restores focus to trigger (`BUTTON`, `aria-label="Masha is already in draft"`).
  - Re-open + `Blue Pick (Ally)` triggers `"Already in draft"` duplicate guard; `Open Draft →` navigates to `#/draft` with Masha queued, persists across `page.reload()`, and `Clear Queued Draft` clears cleanly.
  - `"Popol and Kupa"` card: `h2Right: 224.7 < btnLeft: 293`, `h2ScrollW: 100 === h2ClientW: 100`, `docOverflow: false`.
- **Focused `1280×800` CSV Parity & Interactions (`/MrOffscreenMVP/#/tier-list`)**:
  - Top 5 (`glory:7`) match `data/analytics/tier_lists.csv`: `#1 Masha` (`S+`, `97.46`, `55.4%`, `6.5%`, `66.5%`, `72.9%`), `#2 Obsidia` (`S+`, `94.80`, `52.1%`, `23.4%`, `65.9%`, `89.3%`), `#3 Sun` (`S+`, `93.60`, `52.3%`, `14.9%`, `59.5%`, `74.4%`), `#4 Marcel` (`S+`, `92.25`, `53.1%`, `3.6%`, `69.9%`, `73.4%` vs unquantized CSV `73.5%` — `0.000014` Int16 quantization boundary delta), `#5 Floryn` (`S+`, `91.02`, `52.9%`, `12.5%`, `14.2%`, `26.7%`).
  - `Gold` tab → `#1 Obsidia` (`97.11`), `#2 Bruno` (`82.95` vs CSV `82.98`), `#3 Hanabi` (`74.30` vs CSV `74.28`); `Tank` + `Score by Role` → `25` heroes (`25` in `tier_lists_by_role.csv`), `#1 Masha` (`94.66`); `Rank Delta vs Epic` → `Δ+50.8` (`+4.4%` WR; CSV `97.46 - 46.68 = 50.78`); `Ban%` TanStack sort → `Hirara 84.4%` ↔ `Yve 0.0%`; `NoSuchHeroXYZ` → empty state + `Reset Filters` → `133` rows.
- **Offline / Blocked-Asset Fallback Check (`390×844`, aborting `/assets/heroes/**` & external CDN)**:
  - `133/133` circular SVG monogram fallbacks (`["MA", "OB", "SU", "MA", "FL"]`), `0` visible broken `<img>`, and `6/6` inline `<svg data-lane-fallback>` (`["all", "exp", "mid", "roam", "jungle", "gold"]`).

### 3.3 Documentation, `.gitignore` & Agent Context Continuity Audit
- Cross-checked `README.md`, `data/README.md`, `AGENTS.md`, `.agents/team/{ARCHITECTURE,UX_DESIGN,BACKLOG}.md` against all `23/23` `web/` source/config/test files and `web/package.json` scripts (`dev`, `build`, `typecheck`, `test`, `preview`, `sync-static`): **`0` missing paths, `0` stale active doc references**.
- `.agents/team/BACKLOG.md` preserves exact inventory **`Features=5`, `Stories=15`, `Tasks=49`**, with `F4-S1` and `F4-S2` updated to `Done` (`F4-S0` remains `In QA` pending `F5-S2`; `F4-S3`, `F4-S4`, `F5-S1`, `F5-S2` remain `Backlog`).
- `.gitignore` excludes `web/node_modules/`, `web/dist/`, `web/public/data/`, `web/public/assets/`, `web/.vite/` (verified via `git status --untracked-files=all --short`).
- Prior Batch 1 & Batch 2 baselines preserved (`meta.json`, `tier_lists*`, `model_metrics.json` `4398`/`1330`, `[-0.15, 0.15]` matrices, `524/524` `heroes.min.json` + `782/782` `hero_images.csv` on disk, `weekly_refresh.yml`/`sync_images.yml`/`seasonal_static_sync.yml` `repo-data-write` concurrency + `outputs.data_changed`).

### 3.4 Tracked Remaining Scope (Batches 4–5, Non-Blocking for Batch 3)
1. **`F4-S3` (Batch 4)**: Implement `web/src/engine/draftEngine.ts` (Python parity `±0.0005` incl. `allyLanes`/`enemyLanes`), full Tab 2 `#/draft` 5v5 Draft Room & Counter/Ban Advisor, and `persistence.ts` hardening carry-over (`loadContextState()` manifest validation, `loadDraftState()` `bans` dedup/cap & slot dedup, `normalizeSlotArray` non-null `fallback`).
2. **`F4-S4`, `F5-S1`, `F5-S2` (Batch 5)**: Implement Tab 3 `#/heroes` (lazy `hero_details.min.json`, conditional `combos.length > 0`) & Tab 4 `#/status`, `.github/workflows/deploy_pages.yml` (`workflow_call`) + `ci.yml` Node 20 checks, `ui-ux-designer` pre-QA UX/a11y sign-off (`F5-S1-T5`), and final `F5-S2` QA gate.
3. **`hero_combos` Live Snapshot (`0` rows offline)**: Populates on the next live `sync-static --combos` / `sync-ranks --auto-static` run.

---

## 4. Documentation & Agent Context Gate Checklist (BA + QA Joint Gate)

**Enforced on EVERY story before marking `Done` or granting `QA_GATE.md = APPROVED` (Checked for Batch 3):**

- [x] **Human Documentation (`README.md`, `data/README.md`)**:
  - [x] All CLI commands/flags (`mlbb-ds` + `web/package.json` scripts `dev`, `build`, `typecheck`, `test`, `preview`, `sync-static`) match `src/mlbb_ds/cli.py` and `web/package.json`.
  - [x] All GitHub Actions workflows (`.github/workflows/*.yml`: `ci.yml`, `weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`; `daily_collect.yml` removed) match disk files (`deploy_pages.yml` scoped in Batch 5 `F5-S1`).
  - [x] Processed (`data/processed/`), analytics (`data/analytics/`), compact web (`data/web/*.min.json`), and active `web/` consumer docs (`sync-static.mjs`, `loader.ts` `_score_group` parity, deferred `hero_details.min.json`, Match Presence `pick_rate * 10`, `<kind>.<ext>`) match observed behavior.
- [x] **Agent Context Continuity (`.md` Files)**:
  - [x] `AGENTS.md` reflects current project layout (including `web/` tree), 3-phase status (Batch 3 `F4-S1`/`F4-S2` implemented; Batches 4–5 pending), Node 20 LTS verification commands, and domain invariants.
  - [x] `.agents/team/ARCHITECTURE.md` matches implemented data contracts, web bundle schemas, workflow triggers/concurrency, and Batch 3 `web/` module map (§5.4 item 6).
  - [x] `.agents/team/UX_DESIGN.md` reflects Batch 3 `F4-S1` + `F4-S2` implementation status (`PlaceholderViews.tsx` previews on `#/draft`, `#/heroes`, `#/status`) and preserves Batch 4–5 specs.
  - [x] `.agents/team/BACKLOG.md` story/task statuses (`5 Features, 15 Stories, 49 Tasks`; Batches 1–3 stories `Done`, `F4-S0` `In QA`, Batches 4–5 `Backlog`) and counts are accurate.
  - [x] `.agents/skills/mlbb-team/SKILL.md`, `CHARTER.md`, and `ROLES.md` remain synchronized.
- [x] **BA + QA Dual Sign-Off**:
  - [x] Business Analyst confirmed deliverable docs meet story Acceptance Criteria and Context Continuity Principle.
  - [x] Quality Assurance independently cross-checked doc claims against actual tool outputs, `web/` files, schemas, and `.gitignore` (zero stale active refs, zero missing paths, zero unverified claims).

---

## 5. Technical Release Gate Checklist (Batches 1–3 Verified; Batches 4–5 Pending)

> [!IMPORTANT]
> **Local Toolchain Prerequisite (Batches 3–5 / `F4`–`F5`)**: **Node 20 LTS (`v20.9.0`, `npm 10.1.0`)** is verified at `C:\Program Files\nodejs\` (prepend `$env:PATH = "C:\Program Files\nodejs;$env:PATH"` if missing in agent shells) for `web/` builds, typechecks, Vitest suites, and Vite dev/preview verification. Python `.venv` + `playwright` are available in the workspace for automated browser QA.

Before **any** commit/push for Milestone 1 (`F1`–`F3`) or Milestone 2 (`F4-S1..S4`, `F5`), `quality-assurance` must independently verify and record passing evidence for every applicable item below (alongside Section 4):

- [x] **Code Quality & Python Tests (Batches 1–3 Verified)**: `.\.venv\Scripts\ruff.exe check src tests` exits `0` and `.\.venv\Scripts\pytest.exe -v` passes all `43/43` tests with zero regressions.
- [x] **Pipeline, Analytics & Web Bundle Integrity (Batches 1–3 Verified)**: `mlbb-ds build`, `mlbb-ds analyze`, `mlbb-ds export-web`, `mlbb-ds status`, `mlbb-ds draft-eval`, and `mlbb-ds recommend` contracts verified; `data/web/*.min.json` eager boot is `164,859 B` gz (`< 200 KiB`, 6-slice stress `< 200 KiB`), Int16 dequantization `max_err = 0.000050 <= 0.0001`, `0` bitset mismatches, `524/524` `heroes.min.json` and `782/782` `hero_images.csv` files exist on disk.
- [x] **Batch 3 Frontend Build, Tier Parity & Headless Playwright UI Gate (`F4-S1`, `F4-S2` Verified)**: `npm run typecheck`, `npm test` (`15/15` Vitest incl. `_score_group` real-CSV parity `<= 0.20` `meta_score` & Int16/bitset checks), and `npm run build` (`./` relative paths) exit `0`; `56/56` headless Playwright `(mount × viewport × route)` checks pass across `/` and `/MrOffscreenMVP/` at `360×800`..`430×932` & `1280×800` with `0` console/page/404 errors, `0` `hero_details.min.json` eager fetches, `0` horizontal overflow, `0` overlapping controls, `0` mobile touch targets `< 44×44px` (incl. `Open Draft →` `86.64×44px`), `0` broken images (`1,932` renders + Obsidia/Marcel `head` fallbacks), `Escape` focus restore, `localStorage` draft persistence, `#/tier-list` CSV parity, and offline `133/133` SVG monograms + `6/6` lane SVGs.
- [ ] **Batch 4–5 Frontend Parity, Full Views & UX Sign-Off (`F4-S3`, `F4-S4`, `F5-S1-T5`)** *(Pending — Batches 4–5)*: TS ↔ Python `DraftEngine` parity (`±0.0005` vs unquantized Parquet / exact on quantized inputs, incl. flex `allyLanes`/`enemyLanes`), full `#/draft` (`6`/`10` bans, slot `Popover`, `85dvh` `Radix Dialog`, Advisor), full `#/heroes` (lazy `hero_details.min.json`, conditional `combos.length > 0`) & `#/status`, and `ui-ux-designer` pre-gate UX/a11y sign-off (`F5-S1-T5`).
- [ ] **Batch 5 Automated End-to-End Playwright Gate (`F5-S2`)** *(Pending — Batch 5)*: Re-run full headless Playwright verification across completed `#/tier-list`, `#/draft`, `#/heroes`, and `#/status` views (incl. lazy `hero_details.min.json` network trace on Hero Detail open and conditional `combos.length > 0` rendering) before final Milestone 2 push.
- [ ] **Workflow & GitHub Pages Automation** *(Batch 2 `F1-S3` Verified; Batch 5 `F5-S1` Pending)*: Batch 2 refresh workflows (`weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`, `ci.yml`) verified. *(Pending Batch 5 `F5-S1`: `deploy_pages.yml`, `workflow_call` chaining attachment, and Node 20 checks in `ci.yml`.)*
- [x] **Final QA Sign-Off (Batches 1–3 Approved; Batches 4–5 Require New Sign-Off)**: `QA_GATE.md` updated with timestamped command outputs, Section 4 Documentation & Agent Context Gate confirmation, and explicit `APPROVED` verdict for Batch 3 (`F4-S1` + `F4-S2`) prior to `git commit` / `git push`.
