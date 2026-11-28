# AI Agent Context & Repository Guide (`MrOffscreenMVP`)

This file provides essential project context, invariants, folder contracts, and maintenance rules for AI coding agents working in this repository.

## 1. Project Mission (3-Phase Roadmap)
1. **Phase 1 — Polite, Dynamic Official Data Collection (`src/mlbb_ds/scraper/`, `src/mlbb_ds/dataset/`)**
   - Dynamically discovers Moonton CMS metadata (`/api/act/basev4` → `cdnPrefix.json` + `cdnPrefixLang_en.json`) including live rank tiers, timeframe windows, roles, lanes, and `season_start_time`.
   - Segregates refresh cadences so Moonton's servers are never scraped aggressively:
     - **Daily**: `sync-ranks` (overwrites `data/raw/daily/latest/`, ~30 requests total; supports `--force` to bypass same-day checkpoints and `--auto-static` with `--static-combos/--no-static-combos`)
     - **Diff-only images**: `sync-images` (downloads only missing or URL-changed images into `assets/heroes/<hero_id>/<asset_kind>.<ext>` tracked via `data/raw/static/image_manifest.json`)
     - **Manual / Seasonal**: `sync-static --force --combos` (surfaces detail & combo failures in `SyncSummary.failed` / `last_error`) & `sync-matchups` (bounded concurrency `<= PacingConfig.max_concurrency` with batch checkpoints and `--force`)
   - Normalizes into auto-evolving Parquet + CSV tables in `data/processed/` plus `data/processed/meta.json`.

2. **Phase 2 — Pre-Computed Data Science Analytics (`src/mlbb_ds/analytics/`)**
   - **`tier_list.py`**: Empirical Bayes smoothed win rate + ban/pick Z-score meta tier lists (`S+`..`D`, `meta_score` 0–100) across all `(rank_tier, days_window)` slices, plus lane-normalized and role-normalized tables. Keeps `pick_rate` as normalized hero share (`sum ≈ 1.0`), **Match Presence** = `pick_rate * 10`, and `contest_rate = round(clip(pick_rate * 10.0 + ban_rate, 0.0, 1.0), 6)`.
   - **`matchup_model.py`**: Hybrid Kit-Feature Bilinear Ridge + ALS Latent-Factor model trained on observed `increase_win_rate` edges (`sub_hero`, `sub_hero_last`, `hero_relations`) clipped to `[-0.15, 0.15]` + hero kit vectors (`roles`, `lanes`, `speciality`, `22` `skill_tags`, `abilityshow`) to output complete `133 × 133` counter & synergy matrices (`counter_matrix_base`, `synergy_matrix_base`, preserving exact `0.0` synergy via `is not None`) and raw-only held-out CV metrics without mirrored/prior leakage (`model_metrics.json`).
   - **`draft_engine.py`**: Pure Python 5v5 (10-slot) log-odds draft win-probability scorer (`predict_draft` with optional `ally_lanes` / `enemy_lanes` flex-lane overrides defaulting to `primary_lane`) and lane/role-filtered counter-pick recommender (`recommend_picks`), with `_composition_score()` checking double `gold`/`jungle`/`mid`, tank/support, CC, and 4+ hero physical/magic damage balance.

3. **Phase 3 — GitHub Pages Mobile Draft Pick Web App (Planned in `.agents/team/`)**
   - Will consume compact web JSON exports (`data/web/*.min.json` emitted by `mlbb-ds export-web` *(Planned — F3-S1 / Batch 2)*, including `counter_observed_bits` / `synergy_observed_bits` provenance bitsets and Match Presence `pick_rate * 10`) and `assets/heroes/{hero_id}/{asset_kind}.{ext}` (`local_path` resolved from `hero_images` manifest, since files use `.png`, `.jpg`, or `.webp`).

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
│   ├── ci.yml                        # Lint (ruff) + unit tests (pytest) on push/PR
│   ├── daily_collect.yml             # Daily stats overwrite + Phase 2 analytics recompute
│   ├── sync_images.yml               # Weekly/manual diff-only hero image sync -> commits assets/
│   └── seasonal_static_sync.yml      # Manual seasonal/patch static details & deep matchups
├── assets/heroes/<hero_id>/          # Committed hero image assets (<asset_kind>.<ext>: .png, .jpg, .webp)
├── data/
│   ├── README.md                     # Website & consumer schema/join contract
│   ├── raw/
│   │   ├── static/                   # heroes_catalog.json, details/<id>.json, combos/<id>.json, image_manifest.json
│   │   ├── daily/latest/             # Overwritten daily rank_<tier>_<days>d.json + checkpoint.json
│   │   └── matchups/latest/          # Deep per-hero counter & synergy raw JSONs
│   ├── processed/                    # Normalized Phase 1 tables (.parquet + .csv) + meta.json
│   ├── analytics/                    # Pre-computed Phase 2 tier lists, 133x133 matrices, model_metrics.json
│   └── web/                          # (Planned — F3-S1 / Batch 2) Compact web JSONs (mlbb-ds export-web)
├── src/mlbb_ds/
│   ├── config.py                     # Paths, pacing, fallback constants
│   ├── cli.py                        # Typer CLI entrypoint (`mlbb-ds`)
│   ├── scraper/                      # client.py, models.py, discovery.py, collectors.py
│   ├── dataset/                      # builder.py (auto-evolving schema + meta.json)
│   └── analytics/                    # tier_list.py, matchup_model.py, draft_engine.py
└── tests/                            # pytest unit tests (offline via httpx.MockTransport)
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
  - Before finishing code edits, always run `.\.venv\Scripts\ruff.exe check src tests` (or `ruff check src tests`) and `pytest -v`.
  - Under the `.agents/team/CHARTER.md` governance contract, **no code or workflow change may be pushed to the repository without independent Quality Assurance `APPROVED` sign-off in `.agents/team/QA_GATE.md`**.
