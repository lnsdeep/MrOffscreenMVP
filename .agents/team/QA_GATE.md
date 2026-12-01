# MrOffscreenMVP — Independent QA Release Gate (`QA_GATE.md`)

**Gate Authority**: Quality Assurance (`quality-assurance`) — Independent of Technical Architect and all delivery squads (`DE`, `DS`, `FE`).  
**Last Verified**: `2026-12-02T04:55:00+05:30` (`2026-12-01T23:25:00Z`)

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
| **Batch 4 — Milestone 2B (`F4-S3`)** | `web/src/engine/draftEngine.ts`, `web/src/views/DraftView.tsx`, `web/src/components/HeroPickerDialog.tsx`, `web/src/state/persistence.ts`, `web/src/App.tsx`, `web/src/__tests__/draft{Engine,Room}.test.*`, `README.md`, `data/README.md`, `AGENTS.md`, `.agents/team/{ARCHITECTURE,UX_DESIGN,BACKLOG}.md` | **APPROVED** | Independently verified: `web/` `npm run typecheck` (exit 0), `npm test` (`4` files, `37/37` Vitest incl. `12` `DraftEngine` parity & `recommendBans` tests, `9` `persistence.ts` & `#/draft` tests), `npm run build` (exit 0; `./` relative paths; `5 *.min.json` + `782` hero assets staged), `ruff check src tests` (exit 0), `pytest -v` (`43/43` passed), `164,859 B` (`161.00 KiB` `< 200 KiB`) boot gz. Independent Python `DraftEngine` cross-check across all 8 golden vectors (`GV1`–`GV8`) matches `draftEngine.test.ts` within max prob delta `0.000159 <= 0.0005` (incl. `allyLanes`/`enemyLanes` flex overrides, `recommendPicks`, `recommendBans`, comp warnings); all 3 `persistence.ts` §3.4 carry-overs + `sanitizeDraftState` verified. Headless Chromium Playwright verified **`56/56`** `(mount × viewport × route)` cells (`0` overflow, `52px`/`56px` Context Bar, `0` `<44×44px` mobile targets, `0` overlapping controls, `0` broken `<img>` across `2,212` visible renders incl. `1,932` incremental lazy `#/tier-list` checks, `0` console/page/404 errors, `0` eager `hero_details.min.json` fetches), full `360×800` `#/draft` flows (`6`/`10` rank-aware bans, `680px` `max-h-[85dvh]` `Dialog` + `Escape` focus restore, disabled `Picked`/`Banned`, `aria-live="polite"` Win Prob, mobile `Popover` flex override + `Clear Slot`, `Official GMS`/`Kit Model Est.` tabs + 1-tap insert, `Swap Sides`, `localStorage` reload persistence), `1280×800` `[+ Draft]` → `Open Draft →` → `#/draft`, `.gitignore` hygiene, and BA+QA Doc Gate (`5/15/49` preserved). |
| **Batch 5 (`F4-S4`, `F5-S1`, `F5-S2`)** | `#/heroes` & `#/status` (`F4-S4`), `.github/workflows/{deploy_pages,ci}.yml`, `ui-ux-designer` pre-QA UX sign-off (`F5-S1`), end-to-end Playwright release gate (`F5-S2`; `F4-S0` closes in `F5-S2`) | **PENDING** | 3 remaining Batch 5 stories `Backlog` (`F4-S4`, `F5-S1`, `F5-S2`; `F4-S0` remains `In QA` pending `F5-S2`). Requires independent QA verification prior to any Batch 5 `git push`. |

---

## 3. Observed Verification Evidence (Current Audit — Batch 4 `F4-S3`)

### 3.1 Build, Unit Tests, Python Regression & Local Toolchain
- `$env:PATH = "C:\Program Files\nodejs;$env:PATH"; node -v; npm -v` → **Exit 0**: **`v20.9.0`** and **`10.1.0`**.
- `web/`:
  - `npm run typecheck` (`tsc --noEmit`) → **Exit 0**.
  - `npm test` (`vitest run`) → **Exit 0**: **`4` files, `37 passed (37)`** (`src/__tests__/draftEngine.test.ts`: `12` tests covering `normalizeLaneSlug`, `getTierLookupMap`, `GV1`–`GV8` golden vectors within `±0.0005` incl. flex `allyLanes`/`enemyLanes`, `analyzeComposition`, `O(133)` `recommendBans`; `src/__tests__/loader.test.ts`: `6` tests; `src/__tests__/draftRoom.test.tsx`: `9` tests covering `persistence.ts` §3.4 hardening + `#/draft` UI/state; `src/__tests__/tierList.test.tsx`: `10` tests).
  - `npm run build` (`node scripts/sync-static.mjs && tsc --noEmit && vite build`) → **Exit 0**: staged `5 *.min.json` + `782` hero assets → `web/public/`, built `dist/index.html` (`0.64 kB`), `dist/assets/index-MF_E7p31.css` (`29.58 kB` / `6.52 kB` gz), `dist/assets/index-BrLV1nQD.js` (`386.46 kB` / `117.53 kB` gz); `web/dist/index.html` uses relative `./assets/index-BrLV1nQD.js` & `./assets/index-MF_E7p31.css` paths and `dist/data/web` (5 files) + `dist/assets/heroes` (`782` files) exist.
- Repo root:
  - `.\.venv\Scripts\ruff.exe check src tests` → **Exit 0**: `All checks passed!`
  - `.\.venv\Scripts\pytest.exe -v` → **Exit 0**: **`43 passed in 9.19s`**.
- `data/web/*.min.json` eager boot integrity re-verified: `manifest.min.json` (`1,017` B gz) + `heroes.min.json` (`9,197` B gz) + `tier_lists.min.json` (`45,055` B gz) + `matrices.min.json` (`109,590` B gz) = **`164,859 B` gz (`161.00 KiB` `< 200 KiB`)**, `hero_details.min.json` (`468,205` B raw, lazy-only).

### 3.2 Independent Python ↔ TS `DraftEngine` Parity & `persistence.ts` §3.4 Hardening Audit
- Independently executed Python `DraftEngine(ProjectPaths(Path('.')))` (`src/mlbb_ds/analytics/draft_engine.py`) across all 8 golden vectors (`GV1_empty_glory_7d`..`GV8_recommend_unfiltered_honor_15d`) and cross-checked against `web/src/__tests__/draftEngine.test.ts` + `web/src/engine/draftEngine.ts`:
  - `GV1` (`0.500000`), `GV2` (`0.472995` vs `0.472983`, `Δ=0.000012`), `GV3` (`0.456506` vs `0.456521`, `Δ=0.000015`), `GV4` flex default (`0.387446` vs `0.387372`, `Δ=0.000074`, `Double Jungle`), `GV5` flex override (`0.426031` vs `0.425956`, `Δ=0.000075`, `0` warnings), `GV6` warnings stress (`0.589625` vs `0.589466`, `Δ=0.000159`), `GV7` `epic:30` (`0.531538` vs `0.531515`, `Δ=0.000023`), `GV8` `honor:15` (`0.589369` vs `0.589470`, `Δ=0.000101`). Max delta **`0.000159 <= 0.0005`**, and `recommend_picks` top-5 IDs/scores match exactly.
  - `recommendBans` executes in `O(133)` using `contest_rate`, `meta_score`, positive counter lift vs allies, open enemy lane relevance, and `observed` provenance bitsets (`Official GMS` vs `Kit Model Est.`).
- Verified all `persistence.ts` §3.4 carry-over items: `loadContextState(manifest)` validates `rank` & positive-integer `days` against `manifest`; `loadDraftState()` / `sanitizeDraftState()` deduplicates `allyIds` → `enemyIds` → `bans`, caps `bans` to `banLimit`, and strips unknown hero IDs (e.g. `999999`) + clears orphaned slot lanes when `heroes` is passed; `normalizeSlotArray()` honors non-null `fallback`.

### 3.3 Independent Headless Chromium Playwright Audit (`web/dist/`)
- **56-Cell Matrix (`2` mounts: `/` & `/MrOffscreenMVP/` × `7` viewports: `360×800`, `375×812`, `390×844`, `393×852`, `412×915`, `430×932`, `1280×800` × `4` routes: `#/tier-list`, `#/draft`, `#/heroes`, `#/status`)**:
  - **`56/56` PASSED** (`42/42` non-tier-list cells + `14/14` `#/tier-list` cells with incremental lazy-image scroll verification).
  - `0` horizontal overflow (`scrollWidth <= clientWidth`), `headerHeight` = `52px` on all 6 mobile viewports and `56px` on `1280×800`.
  - `0` mobile touch targets `< 44×44px`, `0` overlapping interactive controls.
  - `0` broken images across **`2,212`** visible `<img>` checks (`1,932` on `#/tier-list` + `280` across `#/draft`, `#/heroes`, `#/status`), `0` `console.error`, `0` `pageerror`, `0` local HTTP `>= 400`/`404` responses, and **`0` `hero_details.min.json` requests**.
- **Interactive Tab 2 `#/draft` (`360×800` at `/MrOffscreenMVP/#/draft`)**:
  - Rank-aware Ban Tray defaults `10` (`0/5`) on `glory` → `6` (`0/3`) on `epic`, preserves manual `10` across `legend`, and `Reset draft` restores `6` (`legend`).
  - `Pick Blue EXP` opens `Radix Dialog` Hero Picker (`680px <= 85dvh`), `Escape` closes and restores focus to `Pick Blue EXP`.
  - Picking `Alpha` updates `aria-live="polite"` Win Prob (`"Blue win probability 49.6%"`) and disables `Alpha` as `Picked` in `Pick Blue Jgl`; picking `Fanny` avoids false `Double Jungle`; mobile slot `Popover` → `Jgl` flex override triggers `Blue: Double Jungle`; `Clear Slot` clears cleanly.
  - `Add Blue Ban 1` → `Obsidia` updates `Blue Ban 1: Obsidia`; `Meta Edge (Log-Odds)` popover opens cleanly; `Draft Advisor` `Counter-Picks` & `Ban Threats` `Radix Tabs` render both `Official GMS` and `Kit Model Est.` badges + 1-tap insert; `Swap Blue and Red sides` swaps sides and persists across `page.reload()`; `Reset draft` clears board.
- **Desktop `1280×800` `[+ Draft]` Flow (`/MrOffscreenMVP/#/tier-list`)**:
  - `Add Masha to draft` → `Blue Pick (Ally)` → `Open Draft →` navigates to `#/draft` with `"Lane assignment for Blue Masha"` slot selector (`0` console/page errors).

### 3.4 Documentation, `.gitignore` & Agent Context Continuity Audit
- Cross-checked `README.md`, `data/README.md`, `AGENTS.md`, `.agents/team/{CHARTER,ROLES,ARCHITECTURE,UX_DESIGN,BACKLOG}.md`, and `.agents/skills/mlbb-team/SKILL.md` against all `30` non-lock `web/` files (`31` incl. `package-lock.json`) and `web/package.json` scripts: **`0` missing paths, `0` stale active references**.
- `.agents/team/BACKLOG.md` preserves exact inventory **`Features=5`, `Stories=15`, `Tasks=49`**, with `F4-S3` updated to `Done` (`F4-S0` remains `In QA` pending `F5-S2`; Batch 5 `F4-S4`, `F5-S1`, `F5-S2` remain `Backlog`).
- `.gitignore` excludes `web/node_modules/`, `web/dist/`, `web/public/data/`, `web/public/assets/`, `web/.vite/` (verified via `git status --untracked-files=all --short`).

### 3.5 Tracked Remaining Scope (Batch 5, Non-Blocking for Batch 4)
1. **`F4-S4`, `F5-S1`, `F5-S2` (Batch 5)**: Implement Tab 3 `#/heroes` (lazy `hero_details.min.json`, conditional `combos.length > 0`) & Tab 4 `#/status`, `.github/workflows/deploy_pages.yml` (`workflow_call`) + `ci.yml` Node 20 checks, `ui-ux-designer` pre-QA UX/a11y sign-off (`F5-S1-T5`), and final `F5-S2` QA gate.
2. **`hero_combos` Live Snapshot (`0` rows offline)**: Populates on the next live `sync-static --combos` / `sync-ranks --auto-static` run.

---

## 4. Documentation & Agent Context Gate Checklist (BA + QA Joint Gate)

**Enforced on EVERY story before marking `Done` or granting `QA_GATE.md = APPROVED` (Checked for Batches 3–4):**

- [x] **Human Documentation (`README.md`, `data/README.md`)**:
  - [x] All CLI commands/flags (`mlbb-ds` + `web/package.json` scripts `dev`, `build`, `typecheck`, `test`, `preview`, `sync-static`) match `src/mlbb_ds/cli.py` and `web/package.json`.
  - [x] All GitHub Actions workflows (`.github/workflows/*.yml`: `ci.yml`, `weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`; `daily_collect.yml` removed) match disk files (`deploy_pages.yml` scoped in Batch 5 `F5-S1`).
  - [x] Processed (`data/processed/`), analytics (`data/analytics/`), compact web (`data/web/*.min.json`), and active `web/` consumer docs (`sync-static.mjs`, `loader.ts` `_score_group` parity, `draftEngine.ts` parity & `recommendBans`, `persistence.ts`, deferred `hero_details.min.json`, Match Presence `pick_rate * 10`, `<kind>.<ext>`) match observed behavior.
- [x] **Agent Context Continuity (`.md` Files)**:
  - [x] `AGENTS.md` reflects current project layout (including `web/` tree), 3-phase status (Batches 3–4 `F4-S1`–`F4-S3` implemented; Batch 5 pending), Node 20 LTS verification commands, and domain invariants.
  - [x] `.agents/team/ARCHITECTURE.md` matches implemented data contracts, web bundle schemas, workflow triggers/concurrency, and Batches 3–4 `web/` module map (§5.4 item 6).
  - [x] `.agents/team/UX_DESIGN.md` reflects Batches 3–4 `F4-S1`–`F4-S3` implementation status (`PlaceholderViews.tsx` previews on `#/heroes`, `#/status`) and preserves Batch 5 specs.
  - [x] `.agents/team/BACKLOG.md` story/task statuses (`5 Features, 15 Stories, 49 Tasks`; Batches 1–4 stories `Done`, `F4-S0` `In QA`, Batch 5 `Backlog`) and counts are accurate.
  - [x] `.agents/skills/mlbb-team/SKILL.md`, `CHARTER.md`, and `ROLES.md` remain synchronized.
- [x] **BA + QA Dual Sign-Off**:
  - [x] Business Analyst confirmed deliverable docs meet story Acceptance Criteria and Context Continuity Principle.
  - [x] Quality Assurance independently cross-checked doc claims against actual tool outputs, `web/` files, schemas, and `.gitignore` (zero stale active refs, zero missing paths, zero unverified claims).

---

## 5. Technical Release Gate Checklist (Batches 1–4 Verified; Batch 5 Pending)

> [!IMPORTANT]
> **Local Toolchain Prerequisite (Batches 3–5 / `F4`–`F5`)**: **Node 20 LTS (`v20.9.0`, `npm 10.1.0`)** is verified at `C:\Program Files\nodejs\` (prepend `$env:PATH = "C:\Program Files\nodejs;$env:PATH"` if missing in agent shells) for `web/` builds, typechecks, Vitest suites, and Vite dev/preview verification. Python `.venv` + `playwright` are available in the workspace for automated browser QA.

Before **any** commit/push for Milestone 1 (`F1`–`F3`) or Milestone 2 (`F4-S1..S4`, `F5`), `quality-assurance` must independently verify and record passing evidence for every applicable item below (alongside Section 4):

- [x] **Code Quality & Python Tests (Batches 1–3 Verified)**: `.\.venv\Scripts\ruff.exe check src tests` exits `0` and `.\.venv\Scripts\pytest.exe -v` passes all `43/43` tests with zero regressions.
- [x] **Pipeline, Analytics & Web Bundle Integrity (Batches 1–3 Verified)**: `mlbb-ds build`, `mlbb-ds analyze`, `mlbb-ds export-web`, `mlbb-ds status`, `mlbb-ds draft-eval`, and `mlbb-ds recommend` contracts verified; `data/web/*.min.json` eager boot is `164,859 B` gz (`< 200 KiB`, 6-slice stress `< 200 KiB`), Int16 dequantization `max_err = 0.000050 <= 0.0001`, `0` bitset mismatches, `524/524` `heroes.min.json` and `782/782` `hero_images.csv` files exist on disk.
- [x] **Batch 3 Frontend Build, Tier Parity & Headless Playwright UI Gate (`F4-S1`, `F4-S2` Verified)**: `npm run typecheck`, `npm test` (`15/15` Vitest incl. `_score_group` real-CSV parity `<= 0.20` `meta_score` & Int16/bitset checks), and `npm run build` (`./` relative paths) exit `0`; `56/56` headless Playwright `(mount × viewport × route)` checks pass across `/` and `/MrOffscreenMVP/` at `360×800`..`430×932` & `1280×800` with `0` console/page/404 errors, `0` `hero_details.min.json` eager fetches, `0` horizontal overflow, `0` overlapping controls, `0` mobile touch targets `< 44×44px` (incl. `Open Draft →` `86.64×44px`), `0` broken images (`1,932` renders + Obsidia/Marcel `head` fallbacks), `Escape` focus restore, `localStorage` draft persistence, `#/tier-list` CSV parity, and offline `133/133` SVG monograms + `6/6` lane SVGs.
- [x] **Batch 4 Frontend Parity & Tab 2 `#/draft` Gate (`F4-S3` Verified)**: `npm run typecheck`, `npm test` (`37/37` Vitest incl. `12` `DraftEngine` parity `max_err=0.000159 <= 0.0005` vs Python Parquet & `recommendBans`, plus `9` `persistence.ts` §3.4 & `#/draft` tests), and `npm run build` exit `0`; `56/56` headless Playwright checks pass across `/` and `/MrOffscreenMVP/` at `360×800`..`430×932` & `1280×800` with `0` errors/overflow/overlaps/small targets/broken images (`2,212` renders) and `0` `hero_details.min.json` eager fetches, plus full `360×800` `#/draft` & `1280×800` `[+ Draft]` interactive flows.
- [ ] **Batch 5 Full Views & UX Sign-Off (`F4-S4`, `F5-S1-T5`)** *(Pending — Batch 5)*: Full `#/heroes` (lazy `hero_details.min.json`, conditional `combos.length > 0`) & `#/status`, and `ui-ux-designer` pre-gate UX/a11y sign-off (`F5-S1-T5`).
- [ ] **Batch 5 Automated End-to-End Playwright Gate (`F5-S2`)** *(Pending — Batch 5)*: Re-run full headless Playwright verification across completed `#/tier-list`, `#/draft`, `#/heroes`, and `#/status` views (incl. lazy `hero_details.min.json` network trace on Hero Detail open and conditional `combos.length > 0` rendering) before final Milestone 2 push.
- [ ] **Workflow & GitHub Pages Automation** *(Batch 2 `F1-S3` Verified; Batch 5 `F5-S1` Pending)*: Batch 2 refresh workflows (`weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`, `ci.yml`) verified. *(Pending Batch 5 `F5-S1`: `deploy_pages.yml`, `workflow_call` chaining attachment, and Node 20 checks in `ci.yml`.)*
- [x] **Final QA Sign-Off (Batches 1–4 Approved; Batch 5 Requires New Sign-Off)**: `QA_GATE.md` updated with timestamped command outputs, Section 4 Documentation & Agent Context Gate confirmation, and explicit `APPROVED` verdict for Batch 4 (`F4-S3`) prior to `git commit` / `git push`.
