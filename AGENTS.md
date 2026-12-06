# AI Agent Context & Repository Guide (`MrOffscreenMVP`)

This file provides essential project context, invariants, folder contracts, and maintenance rules for AI coding agents working in this repository.

## 1. Project Mission (3-Phase Roadmap)
1. **Phase 1 — Polite, Dynamic Official Data Collection (`src/mlbb_ds/scraper/`, `src/mlbb_ds/dataset/`)**
   - Dynamically discovers Moonton CMS metadata (`/api/act/basev4` → `cdnPrefix.json` + `cdnPrefixLang_en.json`) including live rank tiers, timeframe windows, roles, lanes, and `season_start_time`.
   - Segregates refresh cadences so Moonton's servers are never scraped aggressively:
     - **Weekly Automated + Custom On-Demand (`weekly_refresh.yml`)**: `sync-ranks` (overwrites `data/raw/daily/latest/`, ~30 requests total; supports `--force` to bypass same-day checkpoints, `--auto-static` with `--static-combos/--no-static-combos`, and 9 `workflow_dispatch` inputs including optional `sync_images`/`sync_matchups`/`force_refresh`)
     - **Diff-only images (`sync_images.yml`)**: `sync-images` (downloads only missing or URL-changed images into `assets/heroes/<hero_id>/<asset_kind>.<ext>` tracked via `data/raw/static/image_manifest.json`)
     - **Manual / Seasonal (`seasonal_static_sync.yml`)**: `sync-static --force --combos` (surfaces detail & combo failures in `SyncSummary.failed` / `last_error`) & `sync-matchups` (bounded concurrency `<= PacingConfig.max_concurrency` with batch checkpoints and `--force`)
     - **Workflow Concurrency & Pipeline Wiring**: All 3 refresh workflows share `concurrency: { group: repo-data-write, cancel-in-progress: false }`, grant `contents: write`, `pages: write`, and `id-token: write`, run `mlbb-ds build`, `mlbb-ds analyze`, and `mlbb-ds export-web`, expose `outputs.data_changed`, and chain `deploy_pages.yml` via `workflow_call` when `data_changed == 'true'`.
   - Normalizes into auto-evolving Parquet + CSV tables in `data/processed/` plus `data/processed/meta.json`.

2. **Phase 2 — Pre-Computed Data Science Analytics & Web Export (`src/mlbb_ds/analytics/`)**
   - **`tier_list.py`**: Empirical Bayes smoothed win rate + ban/pick Z-score meta tier lists (`S+`..`D`, `meta_score` 0–100) across all `(rank_tier, days_window)` slices, plus lane-normalized and role-normalized tables. Keeps `pick_rate` as normalized hero share (`sum ≈ 1.0`), **Match Presence** = `pick_rate * 10`, and `contest_rate = round(clip(pick_rate * 10.0 + ban_rate, 0.0, 1.0), 6)`.
   - **`matchup_model.py`**: Hybrid Kit-Feature Bilinear Ridge + ALS Latent-Factor model trained on observed `increase_win_rate` edges (`sub_hero`, `sub_hero_last`, `hero_relations`) clipped to `[-0.15, 0.15]` + hero kit vectors (`roles`, `lanes`, `speciality`, `22` `skill_tags`, `abilityshow`) to output complete `133 × 133` counter & synergy matrices (`counter_matrix_base`, `synergy_matrix_base`, preserving exact `0.0` synergy via `is not None`) and raw-only held-out CV metrics without mirrored/prior leakage (`model_metrics.json`).
   - **`draft_engine.py`**: Pure Python 5v5 (10-slot) log-odds draft win-probability scorer (`predict_draft` with optional `ally_lanes` / `enemy_lanes` flex-lane overrides defaulting to `primary_lane`) and lane/role-filtered counter-pick recommender (`recommend_picks`), with `_composition_score()` checking double `gold`/`jungle`/`mid`, tank/support, CC, and 4+ hero physical/magic damage balance.
   - **`web_export.py` (`mlbb-ds export-web`)**: Deterministically emits compact browser bundles (`data/web/{manifest,heroes,tier_lists,matrices,hero_details}.min.json`) under `< 200 KB` gzipped initial boot (`~168–195 KB gz`, staying `< 200 KB gz` even on 6-slice `hero_matchups`) via compact columnar `slices`-only `tier_lists.min.json` (`rate_scale: 10000`, `pick_scale: 100000`, `score_scale: 100`, omitting pre-exploded lane/role tables so `web/` computes lane/role tiers client-side in `< 0.5 ms` via `tier_list.py` `_score_group` parity), diff-delta `slice_overrides`, `counter_observed_bits` / `synergy_observed_bits` base64 bitsets, `manifest.lanes` keyed by numeric CMS IDs (`"1"`–`"5"`), `head_url` + slim `images`, and lazy `hero_details`.

3. **Phase 3 — GitHub Pages Mobile-First Draft Pick Web App (`web/`, `F4-S1`–`F4-S4` & `F5-S1`–`F5-S2` Done, QA Approved)**
   - **Mobile-First UX (`360px`–`390px` primary viewport, `1280px+` desktop progressive enhancement / bonus)** specified in `.agents/team/UX_DESIGN.md`: consumes `data/web/*.min.json` and `assets/heroes/{hero_id}/{asset_kind}.{ext}` (`squarehead`→`head`→`head_url`→SVG monogram for dense grids/cards; `head`/`portrait` for Hero Detail headers), enforces zero horizontal overflow (`scrollWidth <= clientWidth`), `>= 44×44px` touch targets, `dvh` sheets, and `localStorage` draft persistence.
   - **All 4 SPA Tabs (`F4-S1`–`F4-S4`) & Pages CI/CD (`F5-S1`) Done & QA Approved**: React + Vite + TypeScript + Tailwind CSS + Radix UI + TanStack Table + Lucide React SPA in `web/` (`base: "./"`), featuring `web/public/llms.txt` (AI crawler discovery served at `/llms.txt`), `web/scripts/sync-static.mjs` (staging `data/web/*.min.json` and `assets/heroes/` into `web/public/`), `web/src/data/loader.ts` (client-side `_score_group` lane/role tier scoring parity, memoized `getTierLookupMap`, Int16 + `*_observed_bits` bitset decoding, lazy `loadHeroDetails`, `getHeroImage` fallbacks), `web/src/engine/draftEngine.ts` (client-side `predictDraft` / `recommendPicks` within `±0.0005` of Python Parquet `DraftEngine` + `O(133)` `recommendBans` + `Official GMS` / `Kit Model Est.` provenance), hardened `web/src/state/persistence.ts` (manifest context sanitization, cross-slot/ban dedup & cap, rank-aware `6`/`8`/`10` bans, draft mutation helpers), `52px` Context Bar (with `>= 768px` desktop-only GitHub icon link), persistent app `<footer>` (`GitHub` + `llms.txt`), hash routing (`#/tier-list`, `#/draft`, `#/heroes`, `#/status`), **Tab 1 `#/tier-list`** Meta Tier List (`TierListView.tsx`), **Tab 2 `#/draft`** 5v5 Draft Room (top-anchored `visualViewport`-aware `HeroPickerDialog.tsx`, `DraftView.tsx`), **Tab 3 `#/heroes`** Hero & Matchup Explorer (`HeroesView.tsx`, lazy `hero_details.min.json`, conditional combos, Top 10 matchups), and **Tab 4 `#/status`** Data Freshness & Model Trust (`StatusView.tsx`, `manifest.min.json`, manual refresh + **View on GitHub** links).
   - **Frontend Verification**: Node 20 LTS (`v20.9.0` / `npm 10.1.0`) is installed at `C:\Program Files\nodejs\` (prepend `$env:PATH = "C:\Program Files\nodejs;$env:PATH"` if missing in shell); run `npm run typecheck`, `npm test`, and `npm run build` in `web/`.

## 2. Mandatory Dynamic Documentation & Agent Context Rule
> **IMPORTANT FOR AI AGENTS (Checked by Business Analyst & Quality Assurance):**
> Whenever you add, modify, rename, or remove **CLI commands, GitHub Actions workflows, processed/analytics/web tables, schema columns, UI tabs/routes, environment setup steps, or directory layout**, you **MUST update [`README.md`](README.md)**, [`data/README.md`](data/README.md), this `AGENTS.md`, and the relevant `.agents/team/*.md` context files (`ARCHITECTURE.md`, `UX_DESIGN.md`, `BACKLOG.md`, `QA_GATE.md`) in the same task before concluding.
> - **Context Continuity Principle**: Keep `.md` context files concise and authoritative so future coding sessions can act from them directly without re-reading the entire codebase.
> - **BA + QA Doc Gate**: Both Business Analyst and Quality Assurance review deliverable documentation and agent context `.md` files before any work is marked `Done` or approved for push.

## 3. Repository Structure
```text
MrOffscreenMVP/
├── AGENTS.md                         # AI agent context & mandatory README maintenance rule
├── README.md                         # Primary project guide (keep synced dynamically!)
├── .agents/
│   ├── skills/mlbb-team/SKILL.md     # 8-agent team orchestration, doc audit & QA push gate skill
│   └── team/                         # CHARTER.md, ROLES.md, ARCHITECTURE.md, UX_DESIGN.md, BACKLOG.md, QA_GATE.md
├── pyproject.toml / requirements.txt # Python 3.12 packaging & dependencies (`mlbb-ds` CLI)
├── .github/workflows/
│   ├── ci.yml                        # Python 3.12 (ruff + pytest) & Node 20 (typecheck + test + build) on push/PR
│   ├── deploy_pages.yml              # GitHub Pages build/deploy (push, workflow_dispatch, workflow_call)
│   ├── weekly_refresh.yml            # Weekly cron + 9-input dispatch refresh + repo-data-write + deploy-pages call
│   ├── sync_images.yml               # Weekly/manual diff-only hero image sync + build/analyze/export-web + deploy-pages call
│   └── seasonal_static_sync.yml      # Manual seasonal/patch static details, deep matchups, export-web & deploy-pages call
├── assets/heroes/<hero_id>/          # Committed hero image assets (<asset_kind>.<ext>: .png, .jpg, .webp)
├── data/
│   ├── README.md                     # Website & consumer schema/join contract
│   ├── raw/
│   │   ├── static/                   # heroes_catalog.json, details/<id>.json, combos/<id>.json, image_manifest.json
│   │   ├── daily/latest/             # Overwritten daily/weekly rank_<tier>_<days>d.json + checkpoint.json
│   │   └── matchups/latest/          # Deep per-hero counter & synergy raw JSONs
│   ├── processed/                    # Normalized Phase 1 tables (.parquet + .csv) + meta.json
│   ├── analytics/                    # Pre-computed Phase 2 tier lists, 133x133 matrices, model_metrics.json
│   └── web/                          # Compact browser JSONs emitted by mlbb-ds export-web (*.min.json)
├── src/mlbb_ds/
│   ├── config.py                     # Paths, pacing, fallback constants
│   ├── cli.py                        # Typer CLI entrypoint (`mlbb-ds`)
│   ├── scraper/                      # client.py, models.py, discovery.py, collectors.py
│   ├── dataset/                      # builder.py (auto-evolving schema + meta.json)
│   └── analytics/                    # tier_list.py, matchup_model.py, draft_engine.py, web_export.py
├── tests/                            # pytest unit tests (offline via httpx.MockTransport)
└── web/                              # Mobile-first GitHub Pages SPA (F4-S1..S4 & F5-S1..S2 Done, QA Approved)
    ├── index.html, package.json, package-lock.json, tsconfig.json, vite.config.ts, vitest.config.ts
    ├── public/robots.txt              # Search & AI crawler rules pointing to sitemap.xml
    ├── scripts/                      # sync-static.mjs + generate-seo-llms.mjs (auto-emits llms.txt index, 17 split llm/*.txt rank/lane/role files, sitemap.xml & dist/index.html SEO snapshot)
    └── src/
        ├── App.tsx, main.tsx         # App shell, boot skeleton/retry, Context Bar, footer & route switching
        ├── data/                     # lanes.ts, loader.ts (_score_group/Int16/bitset/lookup), types.ts
        ├── engine/                   # draftEngine.ts (5v5 predictDraft, recommendPicks, recommendBans)
        ├── state/                    # persistence.ts (manifest context & draft sanitization), router.ts
        ├── components/               # AddToDraftPopover.tsx, BottomNav.tsx, ContextBar.tsx, GitHubIcon.tsx, HeroAvatar.tsx, HeroPickerDialog.tsx, LaneIcon.tsx, ProvenanceBadge.tsx, TierBadge.tsx
        ├── views/                    # TierListView.tsx (#/tier-list), DraftView.tsx (#/draft), HeroesView.tsx (#/heroes), StatusView.tsx (#/status)
        ├── styles/, test/            # styles/index.css, test/setup.ts
        └── __tests__/                # loader.test.ts, tierList.test.tsx, draftEngine.test.ts, draftRoom.test.tsx, heroesExplorer.test.tsx, statusView.test.tsx
```

## 4. Critical Domain & Data Contracts
- **Counter Sign Convention (`match_type=0`)**:
  - `increase_win_rate` is **always from `hero_id`'s (the `main_hero`'s) perspective**:
    - Positive (`+0.031`) → `hero_id` **counters** `opponent_id` / `sub_hero_id`.
    - Negative (`-0.037`) → `opponent_id` **counters** `hero_id`.
- **Synergy Sign Convention (`match_type=1`)**:
  - Positive (`+0.023`) → good teammate synergy.
  - Negative (`-0.106`) → anti-synergy / double-role comp penalty (e.g., 2 Marksmen).
- **Zero-Playwright Primary Discovery**:
  - `EndpointDiscovery.resolve()` calls Moonton CMS (`basev4` + CDN JSONs) first (3 GETs), falling back to JS scan or `--use-browser` only if needed.
- **Verification & Independent QA Gate**:
  - Before finishing Python code edits, always run `.\.venv\Scripts\ruff.exe check src tests` (or `ruff check src tests`) and `pytest -v`.
  - Before finishing `web/` edits (with Node 20 LTS on `PATH`), always run `npm run typecheck`, `npm test`, and `npm run build` inside `web/`.
  - Under the `.agents/team/CHARTER.md` governance contract, **no code or workflow change may be pushed to the repository without independent Quality Assurance `APPROVED` sign-off in `.agents/team/QA_GATE.md`**.
