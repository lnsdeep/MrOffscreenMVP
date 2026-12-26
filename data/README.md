# Data & Analytics Schema Contract (`data/`)

> **Plain-English Welcome**: Want to poke at MLBB stats in Excel, Google Sheets, pandas, or a notebook? Every dataset in `data/processed/` and `data/analytics/` comes as both **`.csv`** (open anywhere!) and **`.parquet`** (super fast & typed for Python/R/DuckDB). Clone away, remix it, or build your own tool — zero ads, zero paywalls!

This document describes all files produced by `mlbb-ds build` and `mlbb-ds analyze` for downstream **data science notebooks**, **AI agents**, and **MLBB DraftIQ by MrOffscreenMVP** (the mobile-first web app in `web/`).

Every tabular dataset is written in both **`.parquet`** (typed, fast) and **`.csv`** (universal).

---

## 1. Metadata Manifest (`data/processed/meta.json`)
Dynamic game & schema metadata discovered automatically from Moonton CMS:
- `season_start_time_ms` / `season_start_iso`: Official current MLBB season start timestamp.
- `ranks`: Map of canonical rank slug → official `bigrank` ID (e.g., `{"all": 101, "epic": 5, "legend": 6, "mythic": 7, "honor": 8, "glory": 9}`).
- `rank_labels`: Human-readable display labels (e.g., `"glory": "Mythical Glory+"`).
- `timeframes`: Map of day window → label (e.g., `{"1": "Past 1 day", ..., "30": "Past 30 days"}`).
- `roles` & `lanes`: Official role IDs and lane IDs + lane icon URLs (`lanes` is keyed by numeric CMS ID strings `"1"`–`"5"`, e.g. `"1": "EXP Lane"`, `"2": "Mid Lane"`, `"3": "Roam"`, `"4": "Jungle"`, `"5": "Gold Lane"`, so web consumers map lane slug `exp`/`mid`/`roam`/`jungle`/`gold` ↔ CMS numeric ID when rendering `manifest.lanes[cmsId].icon`).
- `tables`: Column names and dtypes for every processed table (auto-updates if Moonton adds new fields).

---

## 2. Processed Phase 1 Tables (`data/processed/`)

| File | Primary / Join Keys | Description |
| :--- | :--- | :--- |
| `heroes.{parquet,csv}` | `hero_id` | Hero catalog, `name`, `roles` (`\|`-joined), `lanes` (`\|`-joined), `primary_lane`, `speciality`, `difficulty`, `ability_durability`, `ability_offense`, `ability_control`, `ability_difficulty`, `recommend_level`, `skill_tags` (precision hard-CC backfill from `skill_desc` when upstream omits `skilltag`: `cc`, `soft_cc`, `mobility`, `sustain`, `true_dmg`; plain slows & self-pulls never tagged `cc`), `head_url`, `portrait_url`, `story`, plus any auto-discovered `extra_*` scalar columns. |
| `hero_skills.{parquet,csv}` | `hero_id`, `skill_index` | Abilities per hero: `skill_name`, `skill_cd`, `skill_cost`, `skill_desc`, `skill_icon_url`, `tags`. |
| `hero_images.{parquet,csv}` | `hero_id`, `asset_kind` | Asset manifest (`head`, `head_big`, `smallmap`, `portrait`, `squarehead`, `squarehead_big`), CDN `url`, `local_path` (`assets/heroes/<hero_id>/<kind>.<ext>`, `.png`/`.jpg`/`.webp`), and `exists_locally`. |
| `hero_relations.{parquet,csv}` | `hero_id`, `relation_type`, `target_hero_id` | Official Moonton static hero relations (`strong`, `weak`, `assist`) with designer explanation text. |
| `hero_combos.{parquet,csv}` | `hero_id`, `combo_id` | Official skill combo tips (`title`, `desc`, real nested `data.skillid` `skill_ids`, and matching `skill_icons`). |
| `hero_rank_stats.{parquet,csv}` | `rank_tier`, `days_window`, `hero_id` | Daily overwritten win rate (`win_rate`), normalized appearance/pick share (`pick_rate`, `sum ≈ 1.0` across all heroes; **Match Presence** = `pick_rate * 10`, `sum ≈ 10.0`), and ban rate (`ban_rate`) across every rank tier × day window. |
| `hero_rank_subheroes.{parquet,csv}` | `rank_tier`, `days_window`, `hero_id`, `sub_hero_id` | Embedded top-5 counters from `hero_rank` with `increase_win_rate` (positive = `hero_id` gains win rate vs `sub_hero_id`). |
| `hero_matchups.{parquet,csv}` | `rank_tier`, `days_window`, `relation_type`, `hero_id`, `target_hero_id` | Deep per-hero counter (`match_type=0`) and synergy (`match_type=1`) edges covering both `rank_side="best"` (`sub_hero`) and `rank_side="worst"` (`sub_hero_last`). |
| `equipment.{parquet,csv}` | `equip_id` | Official Moonton `en_equip.json` (primary truth) + Fandom `Module:Equipment/data` gap-fillers (`gold_cost`, `upgrade_cost`, `recipe_names`, `salability`, `availability`), plus derived `tier` (`basic`/`mid`/`completed`), `built_from_ids`, `stats_clean`, `passives_clean`, `icon_local_path`, `fandom_match`, `data_source`, `source_updated_at`, and `is_stale_vs_patch`. |
| `popular.{parquet,csv}` | `equip_id` | Equipment popularity dataset (`152` rows, built inside `mlbb-ds build` with no model retrain) derived from `hero_full_builds` (`mlbbhub.com`) + `hero_builds` (`mlbbcore.com`): `is_special` (flags potions, `0g`/unpriced, non-salable toggles), `full_build_count`, `flex_count`, `core_hero_count`, `core_pick_sum`, union `hero_count`, `popular_score` (`full_build_count + 0.25*flex_count + core_pick_sum`), and `popular_rank` (`1..N` for ranked items). |
| `emblems.{parquet,csv}` | `emblem_id` | Official Moonton `en_emblem.json` core emblem sets (`All`, `Tank`, `Assassin`, `Mage`, `Fighter`, `Support`, `Marksman`), Level-60 `attributes_clean`, and `icon_local_path`. |
| `emblem_talents.{parquet,csv}` | `talent_id` | Universal Tier 1–3 emblem talents (`26` total: `8` Tier 1, `8` Tier 2, `10` Tier 3) parsed from Fandom `Emblems` templates with `data_source`, `source_updated_at`, and `is_stale_vs_patch`. |
| `battle_spells.{parquet,csv}` | `spell_id` | Official Moonton `en_battle_skill.json` (`__data.*` descriptions & icons) + Fandom `Battle spells` `cooldown_sec` and `unlock_level` (`12/12` matched), with `data_source`, `source_updated_at`, and `is_stale_vs_patch`. |
| `official_patches.{parquet,csv}` | `article_id` | Official Moonton `Patch` articles from GMS `2672947` (`title`, `published_at_ms`, `published_at_iso`, `tags`, `cover_url`) serving as the automated staleness baseline for third-party gap-fillers. |
| `hero_builds.{parquet,csv}` | `hero_id`, `lane`, `rank_tier`, `rank_order` | Ranked hero core build loadouts sourced from [`mlbbcore.com`](https://mlbbcore.com/) (`gms-site/builds.json`, 1 GET/week) and mapped onto official IDs (`spell_id`, `emblem_id`, `talent_ids`, `core_equip_ids`, `mapping_status`, `data_source="mlbbcore"`). |
| `hero_full_builds.{parquet,csv}` | `hero_id`, `slot` | Curated Patch `2.2.38a` **full 6-item builds**, clean human-readable `blessing` string (e.g. `Conceal`, `Favor`, `Ice Retribution` — attached to Movement boots in the UI, never raw JSON), and **`flex_items_json` situational swaps** (`item_id`/`replace_id`/`trigger` plus `kind="blessing"` optional boot-blessing swaps) sourced from [`mlbbhub.com`](https://mlbbhub.com/) (`134/134` heroes, polite HTML/RSC extraction obeying `robots.txt: Allow: /` & avoiding `/api/`). |
| `build_item_mapping.{parquet,csv}` | `source_item_id` | Audit table mapping each unique `mlbbcore.com` build item ID onto our official `equipment` table (`exact_id`, `name_alias`, `hero_exclusive` e.g. Floryn's `10001` `Lantern of Hope`, or `unmapped`), with `gold_cost`, `tier`, `icon_local_path`, `icon_url`, and `usage_count`. |

> **Data Sources & Credits**: Primary game data © **Moonton** (`mobilelegends.com` / `api.gms.moontontech.com`); gold costs (`152/152`), spell cooldowns (`12/12`) & `26` emblem talents from **[MLBB Wiki (Fandom)](https://mobile-legends.fandom.com/wiki/Mobile_Legends:_Bang_Bang_Wiki)**; full 6-item builds, boot blessings & situational swaps from **[MLBB Hub (`mlbbhub.com`)](https://mlbbhub.com/)**; ranked Win%/Pick% core build stats from **[MLBB Core (`mlbbcore.com`)](https://mlbbcore.com/)**.

> **Reference Freshness & Gap Audit (`data/processed/reference_freshness.json`)**: Records `latest_official_patch`, per-source `revid`/`timestamp`/`editor`/`comment`/`sha256`/`is_stale_vs_patch`, row counts, and explicit `gaps` (`equipment_missing_gold_cost`, `spells_missing_cooldown`, `emblem_talent_count`, `recommendmasterplan_nonempty_heroes`, `builds_heroes_mapped`, `builds_missing_heroes`, `builds_unmapped_items`, `builds_unmapped_talents`, `builds_unmapped_spells`, `builds_unmapped_emblems`). No silent drops.

---

## 3. Pre-Computed Phase 2 Analytics (`data/analytics/`)

| File | Primary / Join Keys | Description |
| :--- | :--- | :--- |
| `tier_lists.{parquet,csv}` | `rank_tier`, `days_window`, `hero_id` | Global tier list per rank × day window: `smoothed_win_rate`, `pick_rate` (raw normalized hero share, `sum ≈ 1.0`), `contest_rate` (`round(clip(pick_rate * 10.0 + ban_rate, 0.0, 1.0), 6)` using 10-slot **Match Presence** `pick_rate * 10`), `meta_z`, `meta_score` (0–100), `tier` (`S+`, `S`, `A`, `B`, `C`, `D`), `meta_rank`. |
| `tier_lists_by_lane.{parquet,csv}` | `rank_tier`, `days_window`, `lane`, `hero_id` | Same heroes scored **relative to peers in the same lane** (`exp`, `mid`, `roam`, `jungle`, `gold`), preserving calibrated `contest_rate` and `pick_rate`. |
| `tier_lists_by_role.{parquet,csv}` | `rank_tier`, `days_window`, `role`, `hero_id` | Same heroes scored **relative to peers in the same role** (`Tank`, `Fighter`, `Assassin`, `Mage`, `Marksman`, `Support`), preserving calibrated `contest_rate` and `pick_rate`. |
| `counter_matrix_base.{parquet,csv}` | `hero_id`, `opponent_id` | Complete `N × (N-1)` counter lift matrix (`counter_score`, `observed_lift`, `predicted_lift`, `source`). Pure-NumPy **M4 static blend** (`m4_static_blend_v1`): `0.60 * M2-old+sub` (lean `31 -> 12` SVD, skew-symmetric Bilinear Ridge + spectral-init L-BFGS `ridge=2000, r=6, reg=0.02, censor=0.20`, training-only Mythic `30d` `hero_rank_subheroes` `w=0.25`) + `0.40 * M3-nocrv` (antisymmetric pure-NumPy histogram GBDT on `102` static rich features + inner-OOF graph SVD). Exact `M + M^T == 0` on predicted entries; rejects raw `|increase_win_rate| > 0.15` anomalies (never clipping). |
| `synergy_matrix_base.{parquet,csv}` | `hero_id`, `ally_id` | Complete `N × (N-1)` ally synergy lift matrix (`synergy_score`, `observed_lift`, `predicted_lift`, `source`). Pure-NumPy **M4 static blend** (`m4_static_blend_v1`): `0.65 * M2-rich` (`102` static rich features, symmetric Bilinear Ridge + spectral-init L-BFGS `ridge=300, r=8, reg=0.02, censor=0.50`) + `0.35 * M3-nocrv` (symmetric pure-NumPy histogram GBDT on `102` static rich features + inner-OOF graph SVD). Exact `M == M^T` on predicted entries; preserves exact `0.0` as `source="observed"`. |
| `model_metrics.json` | — | **5-fold unordered-pair-grouped CV** `val_rmse`, `baseline_rmse`, `val_mae`, `sign_accuracy`, `spearman_rho`, `hero_top5_rho`, `hero_top5_ndcg5`, `component_metrics` (`m2_lbfgs_censor`, `m3_gbdt`), `unobserved_stats`, `symmetry_max_error`, `blend_weight`, `elapsed_seconds`, explicit `training_config`, and true `data_freshness`. |

---

## 4. Website / Python Consumer Examples

```python
from pathlib import Path
from mlbb_ds.config import ProjectPaths
from mlbb_ds.analytics.draft_engine import DraftEngine

engine = DraftEngine(ProjectPaths(root=Path(".")))

# 1. Opponent picked Miya; recommend best Gold Lane Marksman counter in Mythical Glory (7d)
recs = engine.recommend_picks(
    ally_ids=[],
    enemy_ids=engine.resolve_hero_ids(["Miya"]),
    lane="gold",
    role="Marksman",
    rank_tier="glory",
    days_window=7,
    top_n=5,
)

# 2. Evaluate a full 5v5 (10-slot) draft win probability (with optional flex-lane overrides)
eval_result = engine.predict_draft(
    ally_ids=engine.resolve_hero_ids(["Tigreal", "Melissa", "Valentina", "Fanny", "Terizla"]),
    enemy_ids=engine.resolve_hero_ids(["Miya", "Estes", "Eudora", "Saber", "Zilong"]),
    rank_tier="glory",
    days_window=7,
    ally_lanes=["roam", "gold", "mid", "jungle", "exp"],
    enemy_lanes=["gold", "roam", "mid", "jungle", "exp"],
)
print(eval_result.ally_win_prob, eval_result.enemy_win_prob)
```

*(Note: `ally_lanes` and `enemy_lanes` are optional in `predict_draft` and `recommend_picks`, falling back per hero to `primary_lane` when omitted or unassigned.)*

---

## 5. Compact Web Bundle (`data/web/*.min.json`)

Generated deterministically by `mlbb-ds export-web` (and automatically by `mlbb-ds analyze --export-web`), emitting lightweight minified JSON bundles (`< 200 KiB` gzipped initial boot across the 4 eager files, `~168–195 KB gz` depending on `hero_matchups` slice count, staying `< 200 KB gz` even with 6-slice `hero_matchups`) into `data/web/`.

**Active Web Consumer (`web/`, `F4-S1`–`F4-S4`)**:
- `web/scripts/sync-static.mjs` stages `data/web/*.min.json` and `assets/heroes/` into `web/public/` (`./data/web/...` and `./assets/heroes/...` at runtime with Vite `base: "./"`).
- `web/src/data/loader.ts` eagerly loads the 4 boot bundles (`manifest`, `heroes`, `tier_lists`, `matrices`), computes lane/role-normalized tiers client-side via `_score_group` parity, memoizes global tier-slice lookups (`getTierLookupMap`), decodes Int16 matrices + `*_observed_bits` base64 bitsets + diff-delta `slice_overrides`, and resolves hero thumbnails via `getHeroImage` (`squarehead` → `head` → `head_url` → circular SVG monogram fallback).
- `web/src/engine/draftEngine.ts` consumes `heroes`, `tier_lists`, and `matrices` (including unclipped `slice_overrides` and `*_observed_bits` provenance) to power `#/draft` client-side `predictDraft` (flex `allyLanes`/`enemyLanes`), `analyzeComposition`, `recommendPicks`, and `O(133)` `recommendBans`.
- `data/web/hero_details.min.json` is **not** requested on initial `#/tier-list` or `#/draft` boot; `loadHeroDetails()` in `web/src/data/loader.ts` lazily fetches and caches it on first hero selection in `#/heroes` (Hero & Matchup Explorer), while `#/status` reads `manifest.min.json` for season clock, freshness timestamps, model CV metrics, and bundle integrity cards.
- `web/public/llms.txt` (emitted at `/llms.txt` and linked via `<link rel="alternate">` in `web/index.html` and the app footer) documents the live website, SPA routes, `data/web/*.min.json` endpoints, `data/analytics/*.csv` repository endpoints, and `https://github.com/lnsdeep/MrOffscreenMVP` for AI agents and crawlers.

| File | Load Strategy | Schema Highlights |
| :--- | :--- | :--- |
| `data/web/manifest.min.json` | Eager | Season clock, rank/timeframe/role metadata, `lanes` (keyed by numeric CMS ID strings `"1"`–`"5"`, requiring slug ↔ ID lookup in `web/` for `manifest.lanes[cmsId].icon`), `model_metrics` (incl. `training_config` and true `data_freshness` snapshot dates + patch staleness), `boot_gzip_bytes`, and output `files` (`{path, rows, bytes, gzip_bytes, sha256}`). |
| `data/web/heroes.min.json` | Eager | Keyed by `str(hero_id)` (ascending order): `{id, name, roles, lanes, primary_lane, speciality, difficulty, ability, skill_tags, head_url, images}`. `images` embeds slim verified `local_path` entries (`head?`, `squarehead?`, `head_big?`, `portrait?`; omits `smallmap`/`squarehead_big`) across `.png`/`.jpg`/`.webp`. |
| `data/web/tier_lists.min.json` | Eager | Compact **columnar integer-scaled `slices`-only** arrays (`rate_scale: 10000`, `pick_scale: 100000`, `score_scale: 100`): `slices["<rank_tier>:<days_window>"]` (`{hero_id[], win_rate_i[], pick_rate_i[], ban_rate_i[], smoothed_wr_i[], meta_score_i[], tier[]}`, sorted so `meta_rank = idx + 1`; UI derives `contest_rate = clip(pick_rate * 10 + ban_rate, 0, 1)` and **Match Presence** `pick_rate * 10`, keeping raw `pick_rate` share `sum ≈ 1.0`). Omits pre-exploded lane/role tables (saving `~30 KB gz` so even 6-slice `hero_matchups` stays `< 200 KB gz`); `web/` computes lane-specific and role-specific tier rankings client-side in `< 0.5 ms` from `slices` + `heroes` via exact `tier_list.py` `_score_group` parity. |
| `data/web/matrices.min.json` | Eager | Ordered `hero_ids`, quantized Int16 (`scale: 10000`) flat `counter_base` & `synergy_base` arrays, base64 provenance bitsets `counter_observed_bits` & `synergy_observed_bits` (`1` iff `source == "observed"`), and diff-only columnar `slice_overrides` (`{counter: {ia, ib, delta}, synergy: {ia, ib, delta}}`). |
| `data/web/hero_details.min.json` | Lazy (Loaded on `#/heroes` detail open) | Keyed by `str(hero_id)`: `{story, skills, relations, combos}` fetched once on first hero selection in `#/heroes` and cached in memory (`< 550 KB` raw). |
| `data/web/hero_builds.min.json` | Lazy (Loaded on `#/heroes` detail open & Draft slot popover) | `mlbbcore.com` builds mapped onto official `equipment`/`emblems`/`battle_spells` and Fandom `emblem_talents` (`items`, `emblems`, `talents`, `spells`, `heroes[id][lane][rank]`), fetched once on demand (`~44.5 KiB` gz; excluded from `< 200 KiB` eager boot budget). |
| `data/web/reference_catalog.min.json` | Lazy (Loaded on `/armory/*`, `/build/`, & Draft `Fight Plan` tab) | Full official Moonton + Fandom catalog: ALL `152` `items` (sorted by `popular_score` desc with potions/`0g` last, enriched with `popular_rank`, `popular_score`, `hero_count`, `build_count`, `flex_count`, `is_special`, and `built_from`/`builds_into` recipes), `7` Lv. 60 `emblems`, `26` `talents` (T1–T3, `26/26` `icon_url`), and `12` `spells` (`cd`, `unlock_level`, `desc`, `12/12` local icons), excluded from `< 200 KiB` eager boot budget. |
