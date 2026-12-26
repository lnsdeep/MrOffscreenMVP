"""5v5 (10-slot) Draft Win-Probability Scorer and Next-Pick Counter Recommender."""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from mlbb_ds.analytics.matchup_model import DEFAULT_MIN_APPEARANCE_RATE, MAX_MATCHUP_LIFT
from mlbb_ds.config import LANE_ALIASES, ProjectPaths

# Calibrated matchup weighting (strictly mirrored in web/src/engine/draftEngine.ts):
# - Down-weight model-predicted pairs so low-data guesses don't overpower official matchups.
# - Gently emphasize same-lane matchups using resolved flex lanes.
OBSERVED_EDGE_WEIGHT = 1.0
PREDICTED_EDGE_WEIGHT = 0.55
SAME_LANE_WEIGHT = 1.25
CROSS_LANE_WEIGHT = 0.95


def _logit(prob: float) -> float:
    clipped = min(max(prob, 0.05), 0.95)
    return float(np.log(clipped / (1.0 - clipped)))


def _sigmoid(x: float) -> float:
    return float(1.0 / (1.0 + np.exp(-np.clip(x, -12.0, 12.0))))


@dataclass(slots=True)
class DraftEvaluation:
    """Calibrated 5v5 draft win probability and decomposed advantage breakdown."""

    rank_tier: str
    days_window: int
    ally_ids: tuple[int, ...]
    enemy_ids: tuple[int, ...]
    ally_win_prob: float
    enemy_win_prob: float
    meta_edge: float
    counter_edge: float
    synergy_edge: float
    comp_edge: float


class DraftEngine:
    """Evaluates partial/complete 5v5 drafts and recommends optimal counter/synergy picks."""

    def __init__(self, paths: ProjectPaths) -> None:
        self.paths = paths
        self._heroes = self._load("processed", "heroes")
        self._tier_lists = self._load("analytics", "tier_lists")
        self._subheroes = self._load("processed", "hero_rank_subheroes")
        self._matchups = self._load("processed", "hero_matchups")
        self._counter_base = self._load("analytics", "counter_matrix_base")
        self._synergy_base = self._load("analytics", "synergy_matrix_base")

        self._hero_meta: dict[int, dict[str, str]] = {}
        if not self._heroes.empty:
            for row in self._heroes.itertuples(index=False):
                self._hero_meta[int(row.hero_id)] = {
                    "name": str(getattr(row, "name", "") or f"hero_{row.hero_id}"),
                    "roles": str(getattr(row, "roles", "") or ""),
                    "lanes": str(getattr(row, "lanes", "") or ""),
                    "primary_lane": str(getattr(row, "primary_lane", "") or ""),
                    "speciality": str(getattr(row, "speciality", "") or ""),
                    "skill_tags": str(getattr(row, "skill_tags", "") or ""),
                }

        self._base_counter_map: dict[tuple[int, int], float] = {
            (int(r.hero_id), int(r.opponent_id)): float(r.counter_score)
            for r in self._counter_base.itertuples(index=False)
        } if not self._counter_base.empty else {}
        self._base_counter_observed: set[tuple[int, int]] = (
            {
                (int(r.hero_id), int(r.opponent_id))
                for r in self._counter_base.itertuples(index=False)
                if str(getattr(r, "source", "")) == "observed"
            }
            if not self._counter_base.empty and "source" in self._counter_base.columns
            else set()
        )

        self._base_synergy_map: dict[tuple[int, int], float] = {
            (int(r.hero_id), int(r.ally_id)): float(r.synergy_score)
            for r in self._synergy_base.itertuples(index=False)
        } if not self._synergy_base.empty else {}

        self._slice_counter_cache: dict[
            tuple[str, int], tuple[dict[tuple[int, int], float], set[tuple[int, int]]]
        ] = {}
        self._slice_synergy_cache: dict[tuple[str, int], dict[tuple[int, int], float]] = {}
        self._slice_tier_cache: dict[tuple[str, int], dict[int, dict[str, float | str]]] = {}

    def _load(self, folder: str, name: str) -> pd.DataFrame:
        base = self.paths.processed_dir if folder == "processed" else self.paths.analytics_dir
        pq = base / f"{name}.parquet"
        csv = base / f"{name}.csv"
        if pq.exists():
            return pd.read_parquet(pq)
        if csv.exists():
            return pd.read_csv(csv)
        return pd.DataFrame()

    def _get_tier_lookup(
        self, rank_tier: str, days_window: int
    ) -> dict[int, dict[str, float | str]]:
        key = (rank_tier, days_window)
        if key in self._slice_tier_cache:
            return self._slice_tier_cache[key]

        if self._tier_lists.empty:
            self._slice_tier_cache[key] = {}
            return {}

        sub = self._tier_lists[
            (self._tier_lists["rank_tier"] == rank_tier)
            & (self._tier_lists["days_window"] == days_window)
        ]
        if sub.empty:
            sub = self._tier_lists.drop_duplicates(subset=["hero_id"])

        lookup: dict[int, dict[str, float | str]] = {}
        for row in sub.itertuples(index=False):
            lookup[int(row.hero_id)] = {
                "smoothed_win_rate": float(getattr(row, "smoothed_win_rate", 0.5)),
                "meta_score": float(getattr(row, "meta_score", 50.0)),
                "tier": str(getattr(row, "tier", "B")),
                "pick_rate": float(getattr(row, "pick_rate", 0.0)),
                "ban_rate": float(getattr(row, "ban_rate", 0.0)),
            }
        self._slice_tier_cache[key] = lookup
        return lookup

    def _get_counter_data(
        self, rank_tier: str, days_window: int
    ) -> tuple[dict[tuple[int, int], float], set[tuple[int, int]]]:
        key = (rank_tier, days_window)
        if key in self._slice_counter_cache:
            return self._slice_counter_cache[key]

        merged = dict(self._base_counter_map)
        observed = set(self._base_counter_observed)
        if not self._subheroes.empty:
            sub = self._subheroes[
                (self._subheroes["rank_tier"] == rank_tier)
                & (self._subheroes["days_window"] == days_window)
            ]
            for row in sub.itertuples(index=False):
                if pd.notna(row.increase_win_rate):
                    val = float(row.increase_win_rate)
                    # Mirror web_export.py: ignore extreme raw sub_hero spikes (>15%).
                    if abs(val) > MAX_MATCHUP_LIFT:
                        continue
                    pair = (int(row.hero_id), int(row.sub_hero_id))
                    merged[pair] = val
                    observed.add(pair)

        if not self._matchups.empty:
            sub_m = self._matchups[
                (self._matchups["rank_tier"] == rank_tier)
                & (self._matchups["days_window"] == days_window)
                & (~self._matchups["relation_type"].astype(str).str.contains("synergy"))
            ]
            for row in sub_m.itertuples(index=False):
                if pd.notna(row.increase_win_rate):
                    val = float(row.increase_win_rate)
                    if abs(val) > MAX_MATCHUP_LIFT:
                        continue
                    app_raw = getattr(row, "appearance_rate", None)
                    if app_raw is not None and pd.notna(app_raw):
                        if float(app_raw) < DEFAULT_MIN_APPEARANCE_RATE:
                            continue
                    pair = (int(row.hero_id), int(row.target_hero_id))
                    merged[pair] = val
                    observed.add(pair)

        result = (merged, observed)
        self._slice_counter_cache[key] = result
        return result

    def _get_counter_map(self, rank_tier: str, days_window: int) -> dict[tuple[int, int], float]:
        return self._get_counter_data(rank_tier, days_window)[0]

    def _get_synergy_map(self, rank_tier: str, days_window: int) -> dict[tuple[int, int], float]:
        key = (rank_tier, days_window)
        if key in self._slice_synergy_cache:
            return self._slice_synergy_cache[key]

        merged = dict(self._base_synergy_map)
        if not self._matchups.empty:
            direct_pairs: set[tuple[int, int]] = set()
            sub_m = self._matchups[
                (self._matchups["rank_tier"] == rank_tier)
                & (self._matchups["days_window"] == days_window)
                & (self._matchups["relation_type"].astype(str).str.contains("synergy"))
            ]
            for row in sub_m.itertuples(index=False):
                if pd.notna(row.increase_win_rate):
                    val = float(row.increase_win_rate)
                    if abs(val) > MAX_MATCHUP_LIFT:
                        continue
                    app_raw = getattr(row, "appearance_rate", None)
                    if app_raw is not None and pd.notna(app_raw):
                        if float(app_raw) < DEFAULT_MIN_APPEARANCE_RATE:
                            continue
                    ia_id, ib_id = int(row.hero_id), int(row.target_hero_id)
                    merged[(ia_id, ib_id)] = val
                    direct_pairs.add((ia_id, ib_id))
                    if (ib_id, ia_id) not in direct_pairs:
                        merged[(ib_id, ia_id)] = val

        self._slice_synergy_cache[key] = merged
        return merged

    def _resolve_team_lanes(
        self,
        team_ids: Sequence[int],
        team_lanes: Sequence[str] | None,
    ) -> list[str]:
        """Resolve effective lane per draft slot, falling back to hero primary_lane."""
        lanes_out: list[str] = []
        for idx, hid in enumerate(team_ids):
            raw_override = ""
            if team_lanes is not None and idx < len(team_lanes):
                raw_override = str(team_lanes[idx] or "").strip().lower()
            if raw_override and raw_override not in ("none", "unassigned"):
                resolved = LANE_ALIASES.get(raw_override, raw_override)
            else:
                raw_primary = str(
                    self._hero_meta.get(hid, {}).get("primary_lane", "") or ""
                ).strip().lower()
                resolved = LANE_ALIASES.get(raw_primary, raw_primary)
            if resolved:
                lanes_out.append(resolved)
        return lanes_out

    def _composition_score(
        self,
        team_ids: Iterable[int],
        team_lanes: Sequence[str] | None = None,
    ) -> float:
        """Score role/lane coverage and penalize duplicate-lane/no-frontline/mono-damage comps."""
        ids = list(team_ids)
        if not ids:
            return 0.0
        resolved_lanes = self._resolve_team_lanes(ids, team_lanes)
        roles: list[str] = []
        has_cc = 0
        has_physical = False
        has_magic = False
        for hid in ids:
            meta = self._hero_meta.get(hid, {})
            hero_roles = {
                r.strip().lower() for r in meta.get("roles", "").split("|") if r.strip()
            }
            roles.extend(hero_roles)
            hero_tags = {
                t.strip().lower() for t in meta.get("skill_tags", "").split("|") if t.strip()
            }
            if "cc" in hero_tags:
                has_cc += 1
            spec = meta.get("speciality", "").lower()
            is_magic = (
                ("mage" in hero_roles)
                or ("magic damage" in spec)
                or ("mixed damage" in spec)
            )
            is_phys = (
                any(r in {"marksman", "assassin", "fighter"} for r in hero_roles)
                and "magic damage" not in spec
            ) or ("mixed damage" in spec)
            if is_magic:
                has_magic = True
            if is_phys:
                has_physical = True

        lane_counts = Counter(resolved_lanes)
        role_counts = Counter(roles)
        score = 0.0
        # Reward distinct lanes, penalize stacking gold/jungle/mid (>1) or >2 same lane.
        score += 0.04 * len(lane_counts)
        for lane, cnt in lane_counts.items():
            if cnt > 1 and lane == "gold":
                score -= 0.14 * (cnt - 1)
            elif cnt > 1 and lane == "jungle":
                score -= 0.12 * (cnt - 1)
            elif cnt > 1 and lane == "mid":
                score -= 0.10 * (cnt - 1)
            elif cnt > 2:
                score -= 0.08 * (cnt - 2)
        if len(ids) >= 3:
            if role_counts.get("tank", 0) + role_counts.get("support", 0) == 0:
                score -= 0.08
            if has_cc == 0:
                score -= 0.06
        if len(ids) >= 4:
            if not has_physical:
                score -= 0.08
            if not has_magic:
                score -= 0.08
        return score

    def resolve_hero_ids(self, names_or_ids: Iterable[str | int]) -> list[int]:
        """Resolve hero names (case-insensitive) or numeric IDs into hero IDs."""
        by_name = {
            m["name"].strip().lower(): hid for hid, m in self._hero_meta.items() if m["name"]
        }
        resolved: list[int] = []
        for item in names_or_ids:
            if isinstance(item, int):
                resolved.append(item)
                continue
            text = str(item).strip()
            if not text:
                continue
            if text.isdigit():
                resolved.append(int(text))
            elif text.lower() in by_name:
                resolved.append(by_name[text.lower()])
            else:
                raise ValueError(f"Unknown hero '{item}'.")
        return resolved

    def predict_draft(
        self,
        ally_ids: Iterable[int],
        enemy_ids: Iterable[int],
        *,
        rank_tier: str = "glory",
        days_window: int = 7,
        ally_lanes: Sequence[str] | None = None,
        enemy_lanes: Sequence[str] | None = None,
    ) -> DraftEvaluation:
        """Compute calibrated 5v5 / partial-draft win probability in log-odds space."""
        allies = tuple(int(x) for x in ally_ids)
        enemies = tuple(int(x) for x in enemy_ids)
        tier_map = self._get_tier_lookup(rank_tier, days_window)
        counter_map, counter_obs = self._get_counter_data(rank_tier, days_window)
        synergy_map = self._get_synergy_map(rank_tier, days_window)

        ally_meta = sum(
            _logit(float(tier_map.get(h, {}).get("smoothed_win_rate", 0.5))) for h in allies
        )
        enemy_meta = sum(
            _logit(float(tier_map.get(h, {}).get("smoothed_win_rate", 0.5))) for h in enemies
        )
        meta_edge = ally_meta - enemy_meta

        # Antisymmetric pairwise counter advantage with lane weighting & uncertainty shrinkage.
        resolved_ally_lanes = self._resolve_team_lanes(allies, ally_lanes)
        resolved_enemy_lanes = self._resolve_team_lanes(enemies, enemy_lanes)
        counter_edge = 0.0
        for idx_a, a in enumerate(allies):
            a_lane = resolved_ally_lanes[idx_a] if idx_a < len(resolved_ally_lanes) else ""
            for idx_e, e in enumerate(enemies):
                e_lane = resolved_enemy_lanes[idx_e] if idx_e < len(resolved_enemy_lanes) else ""
                lane_w = (
                    SAME_LANE_WEIGHT
                    if (a_lane and e_lane and a_lane == e_lane)
                    else CROSS_LANE_WEIGHT
                )
                lift_ae = counter_map.get((a, e), 0.0)
                lift_ea = counter_map.get((e, a), 0.0)
                w_ae = OBSERVED_EDGE_WEIGHT if (a, e) in counter_obs else PREDICTED_EDGE_WEIGHT
                w_ea = OBSERVED_EDGE_WEIGHT if (e, a) in counter_obs else PREDICTED_EDGE_WEIGHT
                counter_edge += 4.0 * lane_w * 0.5 * (lift_ae * w_ae - lift_ea * w_ea)

        # Pairwise internal synergy advantage.
        def _team_syn(team: tuple[int, ...]) -> float:
            total = 0.0
            for idx_i in range(len(team)):
                for idx_j in range(idx_i + 1, len(team)):
                    h1, h2 = team[idx_i], team[idx_j]
                    s12 = synergy_map.get((h1, h2), 0.0)
                    s21 = synergy_map.get((h2, h1), s12)
                    total += 2.5 * 0.5 * (s12 + s21)
            return total

        synergy_edge = _team_syn(allies) - _team_syn(enemies)
        comp_edge = self._composition_score(allies, ally_lanes) - self._composition_score(
            enemies, enemy_lanes
        )

        total_logit = meta_edge + counter_edge + synergy_edge + comp_edge
        ally_prob = _sigmoid(total_logit)
        return DraftEvaluation(
            rank_tier=rank_tier,
            days_window=days_window,
            ally_ids=allies,
            enemy_ids=enemies,
            ally_win_prob=round(ally_prob, 6),
            enemy_win_prob=round(1.0 - ally_prob, 6),
            meta_edge=round(meta_edge, 4),
            counter_edge=round(counter_edge, 4),
            synergy_edge=round(synergy_edge, 4),
            comp_edge=round(comp_edge, 4),
        )

    def recommend_picks(
        self,
        ally_ids: Iterable[int] = (),
        enemy_ids: Iterable[int] = (),
        *,
        banned_ids: Iterable[int] = (),
        lane: str | None = None,
        role: str | None = None,
        rank_tier: str = "glory",
        days_window: int = 7,
        top_n: int = 10,
        ally_lanes: Sequence[str] | None = None,
        enemy_lanes: Sequence[str] | None = None,
    ) -> pd.DataFrame:
        """Rank candidate hero picks for the current draft state, filtered by lane/role."""
        allies = [int(x) for x in ally_ids]
        enemies = [int(x) for x in enemy_ids]
        unavailable = set(allies) | set(enemies) | {int(x) for x in banned_ids}

        norm_lane = LANE_ALIASES.get(lane.strip().lower(), lane.strip().lower()) if lane else None
        norm_role = role.strip().lower() if role else None

        tier_map = self._get_tier_lookup(rank_tier, days_window)
        counter_map = self._get_counter_map(rank_tier, days_window)
        synergy_map = self._get_synergy_map(rank_tier, days_window)
        base_eval = self.predict_draft(
            allies,
            enemies,
            rank_tier=rank_tier,
            days_window=days_window,
            ally_lanes=ally_lanes,
            enemy_lanes=enemy_lanes,
        )

        rows: list[dict[str, Any]] = []
        for hid, meta in sorted(self._hero_meta.items()):
            if hid in unavailable:
                continue
            hero_lanes = {p.strip().lower() for p in meta["lanes"].split("|") if p.strip()}
            hero_roles = {p.strip().lower() for p in meta["roles"].split("|") if p.strip()}
            if norm_lane and norm_lane not in hero_lanes:
                continue
            if norm_role and norm_role not in hero_roles:
                continue

            candidate_ally_lanes = (
                [*ally_lanes, norm_lane]
                if (ally_lanes is not None and norm_lane and len(ally_lanes) == len(allies))
                else ally_lanes
            )
            after = self.predict_draft(
                [*allies, hid],
                enemies,
                rank_tier=rank_tier,
                days_window=days_window,
                ally_lanes=candidate_ally_lanes,
                enemy_lanes=enemy_lanes,
            )
            avg_counter = (
                float(
                    np.mean(
                        [
                            0.5 * (counter_map.get((hid, e), 0.0) - counter_map.get((e, hid), 0.0))
                            for e in enemies
                        ]
                    )
                )
                if enemies
                else 0.0
            )
            avg_synergy = (
                float(np.mean([synergy_map.get((hid, a), 0.0) for a in allies]))
                if allies
                else 0.0
            )
            t_info = tier_map.get(hid, {})
            rows.append(
                {
                    "hero_id": hid,
                    "hero_name": meta["name"],
                    "roles": meta["roles"],
                    "lanes": meta["lanes"],
                    "tier": t_info.get("tier", "B"),
                    "meta_score": t_info.get("meta_score", 50.0),
                    "smoothed_win_rate": t_info.get("smoothed_win_rate", 0.5),
                    "avg_counter_vs_enemies": round(avg_counter, 5),
                    "avg_synergy_with_allies": round(avg_synergy, 5),
                    "draft_win_prob": round(after.ally_win_prob, 5),
                    "win_prob_delta": round(after.ally_win_prob - base_eval.ally_win_prob, 5),
                }
            )

        df = pd.DataFrame(rows)
        if df.empty:
            return df
        return (
            df.sort_values(
                ["draft_win_prob", "avg_counter_vs_enemies", "meta_score"],
                ascending=[False, False, False],
            )
            .head(top_n)
            .reset_index(drop=True)
        )
