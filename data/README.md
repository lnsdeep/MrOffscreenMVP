# Data & Analytics Schema Contract (`data/`)

This document describes all files produced by `mlbb-ds build` and `mlbb-ds analyze` for downstream **data science notebooks**, **AI agents**, and the **Phase 3 Mobile Draft Pick Web App**.

Every tabular dataset is written in both **`.parquet`** (typed, fast) and **`.csv`** (universal).

---

## 1. Metadata Manifest (`data/processed/meta.json`)
Dynamic game & schema metadata discovered automatically from Moonton CMS:
- `season_start_time_ms` / `season_start_iso`: Official current MLBB season start timestamp.
- `ranks`: Map of canonical rank slug → official `bigrank` ID (e.g., `{"all": 101, "epic": 5, "legend": 6, "mythic": 7, "honor": 8, "glory": 9}`).
- `rank_labels`: Human-readable display labels (e.g., `"glory": "Mythical Glory+"`).
- `timeframes`: Map of day window → label (e.g., `{"1": "Past 1 day", ..., "30": "Past 30 days"}`).
- `roles` & `lanes`: Official role IDs and lane IDs + lane icon URLs.
- `tables`: Column names and dtypes for every processed table (auto-updates if Moonton adds new fields).

---

## 2. Processed Phase 1 Tables (`data/processed/`)

| File | Primary / Join Keys | Description |
| :--- | :--- | :--- |
| `heroes.{parquet,csv}` | `hero_id` | Hero catalog, `name`, `roles` (`\|`-joined), `lanes` (`\|`-joined), `primary_lane`, `speciality`, `difficulty`, `ability_durability`, `ability_offense`, `ability_control`, `ability_difficulty`, `recommend_level`, `skill_tags`, `head_url`, `portrait_url`, `story`, plus any auto-discovered `extra_*` scalar columns. |
| `hero_skills.{parquet,csv}` | `hero_id`, `skill_index` | Abilities per hero: `skill_name`, `skill_cd`, `skill_cost`, `skill_desc`, `skill_icon_url`, `tags`. |
| `hero_images.{parquet,csv}` | `hero_id`, `asset_kind` | Asset manifest (`head`, `head_big`, `smallmap`, `portrait`, `squarehead`, `squarehead_big`), CDN `url`, `local_path` (`assets/heroes/<hero_id>/<kind>.<ext>`, `.png`/`.jpg`/`.webp`), and `exists_locally`. |
| `hero_relations.{parquet,csv}` | `hero_id`, `relation_type`, `target_hero_id` | Official Moonton static hero relations (`strong`, `weak`, `assist`) with designer explanation text. |
| `hero_combos.{parquet,csv}` | `hero_id`, `combo_id` | Official skill combo tips (`title`, `desc`, `skill_ids`). |
| `hero_rank_stats.{parquet,csv}` | `rank_tier`, `days_window`, `hero_id` | Daily overwritten win rate (`win_rate`), normalized appearance/pick share (`pick_rate`, `sum ≈ 1.0` across all heroes; **Match Presence** = `pick_rate * 10`, `sum ≈ 10.0`), and ban rate (`ban_rate`) across every rank tier × day window. |
| `hero_rank_subheroes.{parquet,csv}` | `rank_tier`, `days_window`, `hero_id`, `sub_hero_id` | Embedded top-5 counters from `hero_rank` with `increase_win_rate` (positive = `hero_id` gains win rate vs `sub_hero_id`). |
| `hero_matchups.{parquet,csv}` | `rank_tier`, `days_window`, `relation_type`, `hero_id`, `target_hero_id` | Deep per-hero counter (`match_type=0`) and synergy (`match_type=1`) edges covering both `rank_side="best"` (`sub_hero`) and `rank_side="worst"` (`sub_hero_last`). |

---

## 3. Pre-Computed Phase 2 Analytics (`data/analytics/`)

| File | Primary / Join Keys | Description |
| :--- | :--- | :--- |
| `tier_lists.{parquet,csv}` | `rank_tier`, `days_window`, `hero_id` | Global tier list per rank × day window: `smoothed_win_rate`, `pick_rate` (raw normalized hero share, `sum ≈ 1.0`), `contest_rate` (`round(clip(pick_rate * 10.0 + ban_rate, 0.0, 1.0), 6)` using 10-slot **Match Presence** `pick_rate * 10`), `meta_z`, `meta_score` (0–100), `tier` (`S+`, `S`, `A`, `B`, `C`, `D`), `meta_rank`. |
| `tier_lists_by_lane.{parquet,csv}` | `rank_tier`, `days_window`, `lane`, `hero_id` | Same heroes scored **relative to peers in the same lane** (`exp`, `mid`, `roam`, `jungle`, `gold`), preserving calibrated `contest_rate` and `pick_rate`. |
| `tier_lists_by_role.{parquet,csv}` | `rank_tier`, `days_window`, `role`, `hero_id` | Same heroes scored **relative to peers in the same role** (`Tank`, `Fighter`, `Assassin`, `Mage`, `Marksman`, `Support`), preserving calibrated `contest_rate` and `pick_rate`. |
| `counter_matrix_base.{parquet,csv}` | `hero_id`, `opponent_id` | Complete `N × (N-1)` counter lift matrix (`counter_score`, `observed_lift`, `predicted_lift`, `source`). Observed lifts are clipped to `[-0.15, 0.15]`; positive `counter_score` means `hero_id` counters `opponent_id`. |
| `synergy_matrix_base.{parquet,csv}` | `hero_id`, `ally_id` | Complete `N × (N-1)` ally synergy lift matrix (`synergy_score`, `observed_lift`, `predicted_lift`, `source`). Observed lifts are clipped to `[-0.15, 0.15]` (preserving exact `0.0` as `source="observed"`); positive = good duo; negative = anti-synergy (e.g. double Marksman). |
| `model_metrics.json` | — | Raw-only held-out cross-validation `val_rmse`, `baseline_rmse`, `val_mae`, `sign_accuracy` (evaluated strictly on held-out raw edges without mirrored or `hero_relations` prior leakage), and `observed_edges`. |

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

## 5. Compact Web Bundle (`data/web/*.min.json`) — *(Planned — F3-S1 / Batch 2)*

Once implemented in Batch 2 (`F3-S1`), `mlbb-ds export-web` *(Planned — F3-S1 / Batch 2)* will deterministically emit lightweight minified JSON bundles (`< 200 KB` gzipped initial boot) into `data/web/`:

| Planned File | Load Strategy | Schema Highlights |
| :--- | :--- | :--- |
| `data/web/manifest.min.json` | Eager | Season clock, rank/timeframe/lane/role metadata, `model_metrics`, and output file hashes/counts. |
| `data/web/heroes.min.json` | Eager | Hero metadata keyed by `hero_id` with verified `local_path` images (`assets/heroes/<hero_id>/<kind>.<ext>`, `.png`/`.jpg`/`.webp`). |
| `data/web/tier_lists.min.json` | Eager | Grouped by `"<rank_tier>:<days_window>"` plus `lane_tiers` / `role_tiers`, keeping raw `pick_rate` share (`sum ≈ 1.0`) alongside `contest_rate` (UI renders **Match Presence** as `pick_rate * 10`). |
| `data/web/matrices.min.json` | Eager | Ordered `hero_ids`, quantized Int16 (`scale: 10000`) `counter_base` & `synergy_base` arrays, base64 provenance bitsets `counter_observed_bits` & `synergy_observed_bits` (`1` iff `source == "observed"`), and sparse `slice_overrides`. |
| `data/web/hero_details.min.json` | Lazy | Per-hero `story`, `skills`, `relations`, and `combos` loaded on hero detail inspection. |
