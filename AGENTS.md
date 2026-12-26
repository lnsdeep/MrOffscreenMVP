# AI Agent Context & Repository Guide (`MrOffscreenMVP`)

This file provides essential project context, invariants, folder contracts, and maintenance rules for AI coding agents working in this repository.

## 1. Project Mission (3-Phase Roadmap)
1. **Phase 1 — Polite, Dynamic Official Data Collection (`src/mlbb_ds/scraper/`, `src/mlbb_ds/dataset/`)**
   - Dynamically discovers Moonton CMS metadata (`/api/act/basev4` → `cdnPrefix.json` + `cdnPrefixLang_en.json`) including live rank tiers, timeframe windows, roles, lanes, and `season_start_time`.
   - Segregates refresh cadences so Moonton's servers are never scraped aggressively:
     - **Weekly Automated + Custom On-Demand (`weekly_refresh.yml`)**: `sync-ranks` (overwrites `data/raw/daily/latest/`, ~30 requests total; supports `--force` to bypass same-day checkpoints, `--auto-static` with `--static-combos/--no-static-combos`, and 9 `workflow_dispatch` inputs including optional `sync_images`/`sync_matchups`/`force_refresh`)
     - **Diff-only images (`sync_images.yml`)**: `sync-images` (downloads only missing or URL-changed images into `assets/heroes/<hero_id>/<asset_kind>.<ext>` tracked via `data/raw/static/image_manifest.json`)
     - **Manual / Seasonal (`seasonal_static_sync.yml`)**: `sync-static --force --combos` (surfaces detail & combo failures in `SyncSummary.failed` / `last_error`) & `sync-matchups` (bounded concurrency `<= PacingConfig.max_concurrency` with batch checkpoints and `--force`)
     - **Wednesday Reference Sync (`weekly_reference_sync.yml`, `0 2 * * 3`)**: `sync-reference` (official: dynamically derived `<cdn_base>/en_{equip,emblem,battle_skill}.json` + GMS `2672947` Patch Notes; Fandom `api.php` gap-fillers: `Module:Equipment/data`, `Battle spells`, `Emblems` incl. `athena s shield`→`valkyrie s shield` alias giving `152/152` gold costs; **`mlbbcore.com` ranked WR% cores**: 1 polite GET; **`mlbbhub.com` full 6-item + `flexItems` builds**: polite HTML/RSC extractor obeying `robots.txt: Allow: /`, avoiding `/api/`, `134/134` heroes, `--full-builds/--no-full-builds` / `include_full_builds`; diff-only icons in `assets/reference/`; zero-request `recommendmasterplan` watcher).
     - **Workflow Concurrency & Separated Refresh Pipelines**: All 4 refresh workflows share `concurrency: { group: repo-data-write, cancel-in-progress: false }`, grant `contents: write`, `pages: write`, and `id-token: write`, expose `outputs.data_changed`, and chain `deploy_pages.yml` via `workflow_call` when `data_changed == 'true'`. **Model retraining (`mlbb-ds analyze`) only runs when stats or matchups change**: `weekly_refresh.yml` runs `build → analyze (parameterized 5-fold CV) → export-web`; `seasonal_static_sync.yml` defaults to `matchup_days: "30"` (`804` reqs, 50% faster) and gates `analyze` on `inputs.sync_matchups == true`; `weekly_reference_sync.yml` runs `build → export-web` only (no retrain); `sync_images.yml` skips `build`/`export-web` entirely when zero assets changed (no retrain).
   - Normalizes into auto-evolving Parquet + CSV tables in `data/processed/` plus `data/processed/meta.json` and `data/processed/reference_freshness.json` (and reconciles already-committed local `assets/heroes/<id>/<kind>.<ext>` files into `hero_images`).

2. **Phase 2 — Pre-Computed Data Science Analytics & Web Export (`src/mlbb_ds/analytics/`)**
   - **`tier_list.py`**: Empirical Bayes smoothed win rate + ban/pick Z-score meta tier lists (`S+`..`D`, `meta_score` 0–100) across all `(rank_tier, days_window)` slices, plus lane-normalized and role-normalized tables. Keeps `pick_rate` as normalized hero share (`sum ≈ 1.0`), **Match Presence** = `pick_rate * 10`, and `contest_rate = round(clip(pick_rate * 10.0 + ban_rate, 0.0, 1.0), 6)`.
   - **`matchup_model.py` + `matchup_features.py` + `matchup_solvers.py`**: Zero-dependency pure-NumPy **M4 static blend** (`m4_static_blend_v1`, fixed seed `123`, zero external ML libs, no pairwise `min_win_rate` curves). **Counter**: `0.60 * M2-old+sub` (lean `31 -> 12` SVD, skew-symmetric Bilinear Ridge + spectral-init L-BFGS `ridge=2000, r=6, reg=0.02, censor=0.20`, training-only Mythic `30d` `hero_rank_subheroes` `w=0.25`) + `0.40 * M3-nocrv` (antisymmetric pure-NumPy second-order histogram GBDT `d=3, n=90, lr=0.05, reg=25` on `102` static rich features + inner-OOF SVD graph embeddings). **Synergy**: `0.65 * M2-rich` (`102` static rich features, symmetric Bilinear Ridge + spectral-init L-BFGS `ridge=300, r=8, reg=0.02, censor=0.50`) + `0.35 * M3-nocrv`. Enforces exact `M + M^T == 0` (Counter) and `M == M^T` (Synergy) on predicted matrices (`symmetry_max_error = 0.0`), rejects raw `|increase_win_rate| > 0.15` anomalies (never clipping), preserves exact `0.0` synergy via `is not None`, and logs **5-fold unordered-pair-grouped CV** (`RMSE`, `MAE`, `Spearman rho`, `Sign Accuracy`, `Hero Top-5 rho`, `NDCG@5`, `unobserved_stats`, `component_metrics`) + `training_config` + `data_freshness` in `model_metrics.json`.
   - **`dataset/builder.py` precision `skill_tags` backfill**: Whenever Moonton omits `skilltag`, infers tags deterministically from `hero_skills.skill_desc` — `"cc"` strictly for hard CC / lockdown (excluding plain slows & self-pulls like Fanny's cable), alongside `"soft_cc"`, `"mobility"`, `"sustain"`, and `"true_dmg"`.
   - **`draft_engine.py`**: Pure Python 5v5 (10-slot) log-odds draft win-probability scorer (`predict_draft` with optional `ally_lanes` / `enemy_lanes` flex-lane overrides defaulting to `primary_lane`) and lane/role-filtered counter-pick recommender (`recommend_picks`), with `_composition_score()` checking double `gold`/`jungle`/`mid`, tank/support, CC, and 4+ hero physical/magic damage balance.
   - **`web_export.py` (`mlbb-ds export-web`)**: Deterministically emits compact browser bundles (`data/web/{manifest,heroes,tier_lists,matrices,hero_details,hero_builds,reference_catalog}.min.json`) under `< 200 KB` gzipped initial boot (`~188.2 KB` gz on 6-slice `hero_matchups` + M4 matrices after filtering `>±15%` & `<0.2%` pick-rate `hero_matchups` overrides), forwards `training_config` + `data_freshness` in `manifest.min.json`, strips `<font>` markup and expands `<1005>`–`<1999>` stat tokens once via `_format_skill_desc()` in `hero_details.min.json`, and keeps lazy `hero_details` + lazy `hero_builds` + lazy `reference_catalog` (excluded from `boot_gzip_bytes`).

3. **Phase 3 — MLBB DraftIQ by MrOffscreenMVP (`web/`, `F4`–`F18` Done)**
   - **Mobile-First UX (`360px`–`390px` primary viewport, `1280px+` desktop progressive enhancement / bonus)** specified in `.agents/team/UX_DESIGN.md`: **free, ad-free, open-source** web app (`MLBB DraftIQ` in header, `MLBB DraftIQ by MrOffscreenMVP` in titles/footer/SEO/LLM), consumes `data/web/*.min.json` and `assets/heroes/{hero_id}/{asset_kind}.{ext}` (`squarehead`→`head`→`head_url`→SVG monogram for dense grids/cards; `head`/`portrait` for Hero Detail headers), keeps clean **Roam/Jungle boot blessings attached to Movement boots** (never Battle Spell, never raw dict JSON), enforces zero horizontal overflow (`scrollWidth <= clientWidth`), `>= 44×44px` touch targets, `dvh` sheets, and `localStorage` draft persistence (`mlbb_draftlab_*` keys preserved).
   - **All 6 Top-Level Nav Tabs (`Meta`, `Draft`, `Heroes`, `Build`, `Armory`, `Trust`), Pre-Rendered HTTP 200 SEO Hubs & 10/10 LLM Knowledge Feeds**: React + Vite + TypeScript + Tailwind CSS + Radix UI + TanStack Table + Lucide React SPA in `web/` (`base: "./"`), with `web/scripts/generate-seo-llms.mjs` (`DEFAULT_LLM_TIMEFRAME = "7"`, true `rank_stats_snapshot_date`/`matchups_snapshot_date` + official patch version, deduplicated Roam/Jungle headers, zero regex hygiene defects) emitting `llms.txt` (`8.2 KiB` w/ prominent citation & Domain Rules) + **`158` split `llm/*.txt` files** (adds compact `meta-summary.txt`, `6` rank meta, `11` lane/role counters, `equipment-popular.txt`, `equipment.txt`, `spells.txt`, `emblems.txt`, `faq.txt`, `builds-index.txt`, and **`134` individual `llm/heroes/<slug>.txt` profiles** w/ `&l=` Build Lab links), AI-crawler-friendly `robots.txt`, strict `sitemap.xml` (`19` Wave-1 hubs + quality-gated `/heroes/<slug>/`, excluding `/status/`), and `154` pre-rendered `HTTP 200` static HTML pages aligned to `:7` with dynamic `${heroCount}x${heroCount}` JSON-LD. Locked by `web/src/__tests__/llmQuality.test.ts` (48%–52% pick-weighted WR sanity, 0 hygiene defects, link/orphan & size budget gates). `heroSearch.ts` provides cross-lane + Damerau-Levenshtein fuzzy search; `equipmentFilter.ts` powers **`Completed` + `Popular`** defaults (sinking potions & `0g` items to the bottom) across both `ArmoryView` and `BuildLabView` slot pickers; `BuildLabView` features **visual icon pickers** (Radix `Dialog`, `12/12` spells, `7/7` emblems, `26/26` talents) + hardened `?h&l&s&e&t&i` shareable URLs (base hero stats verified absent from datasets & skipped); `counterItems.ts` + `fightPlan.ts` power the merged Draft **`Fight Plan`** tab.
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
├── CONTRIBUTING.md                   # Friendly welcome guide for players, devs & AI contributors
├── README.md                         # Human-friendly project guide (keep synced dynamically!)
├── .agents/
│   ├── skills/mlbb-team/SKILL.md     # 8-agent team orchestration, doc audit & QA push gate skill
│   └── team/                         # CHARTER.md, ROLES.md, ARCHITECTURE.md, UX_DESIGN.md, BACKLOG.md, QA_GATE.md
├── pyproject.toml / requirements.txt # Python 3.12 packaging & dependencies (`mlbb-ds` CLI)
├── .github/workflows/
│   ├── ci.yml                        # Python 3.12 (ruff + pytest) & Node 20 (typecheck + test + build) on push/PR
│   ├── deploy_pages.yml              # GitHub Pages build/deploy (push, workflow_dispatch, workflow_call)
│   ├── weekly_refresh.yml            # Weekly cron (Sun 01:30 UTC) + parameterized 5-fold CV analyze + deploy-pages call
│   ├── weekly_reference_sync.yml     # Wednesday 02:00 UTC reference data + Fandom/mlbbcore/mlbbhub (no model retrain) + deploy-pages call
│   ├── sync_images.yml               # Sun 03:00 UTC diff-only hero images (skips build/export if unchanged, no retrain) + deploy-pages call
│   └── seasonal_static_sync.yml      # Manual seasonal static/combos & 30d deep matchups (analyze gated on sync_matchups) + deploy-pages call
├── assets/
│   ├── heroes/<hero_id>/             # Committed hero image assets (<asset_kind>.<ext>: .png, .jpg, .webp)
│   └── reference/{equip,emblems,spells}/ # Diff-only official reference icons (<id>.<ext>)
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
│   ├── config.py                     # Paths, pacing, Fandom API & fallback constants
│   ├── cli.py                        # Typer CLI entrypoint (`mlbb-ds`, incl. `sync-reference`)
│   ├── scraper/                      # client.py, models.py, discovery.py, collectors.py, reference.py
│   ├── dataset/                      # builder.py (auto-evolving schema + meta.json + local asset reconciliation), reference_builder.py
│   └── analytics/                    # tier_list.py, matchup_model.py, matchup_features.py, matchup_solvers.py, draft_engine.py, web_export.py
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
        ├── components/               # AddToDraftPopover.tsx, BottomNav.tsx, ContextBar.tsx, GitHubIcon.tsx, HeroAvatar.tsx, HeroBuildsSection.tsx, HeroPickerDialog.tsx, LaneIcon.tsx, ProvenanceBadge.tsx, TierBadge.tsx
        ├── views/                    # TierListView.tsx (#/tier-list), DraftView.tsx (#/draft), HeroesView.tsx (#/heroes), StatusView.tsx (#/status)
        ├── styles/, test/            # styles/index.css, test/setup.ts
        └── __tests__/                # loader.test.ts, tierList.test.tsx, draftEngine.test.ts, draftRoom.test.tsx, heroBuilds.test.tsx, heroesExplorer.test.tsx, statusView.test.tsx, seoRouting.test.ts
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
- **Dynamic-Data & Upstream-Drift Rule (Preventing Hero-Release / API-Change CI Breakage)**:
  - **Never hardcode hero counts** (`133`, `134`, etc.), **specific image kinds** (`squarehead` must always fall back to `head` → `head_url` → SVG monogram), or **upstream `skill_tags` assumptions** in tests, UI copy, or SEO metadata. Always derive counts from `manifest.hero_count` / `Object.keys(heroes).length`.
  - When rebasing onto automated weekly refresh commits, always re-run `npm test` against the **rebased** `data/web/` snapshot before pushing.
- **Verification & Independent QA Gate**:
  - Before finishing Python code edits, always run `.\.venv\Scripts\ruff.exe check src tests` (or `ruff check src tests`) and `pytest -v`.
  - Before finishing `web/` edits (with Node 20 LTS on `PATH`), always run `npm run typecheck`, `npm test`, and `npm run build` inside `web/`.
  - Under the `.agents/team/CHARTER.md` governance contract, **no code or workflow change may be pushed to the repository without independent Quality Assurance `APPROVED` sign-off in `.agents/team/QA_GATE.md`**.
