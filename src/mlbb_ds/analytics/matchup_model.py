"""Hybrid Kit-Feature + Latent-Factor 133x133 Counter & Synergy matrix completion."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from mlbb_ds.analytics.tier_list import _save_table
from mlbb_ds.config import ProjectPaths

MAX_MATCHUP_LIFT = 0.15
DEFAULT_MATCHUP_RANKS: tuple[str, ...] = ("mythic", "honor", "glory")
DEFAULT_MATCHUP_DAYS: tuple[int, ...] = (30,)
DEFAULT_SUBHERO_RANKS: tuple[str, ...] = ("all", "epic", "legend", "mythic")
DEFAULT_SUBHERO_DAYS: tuple[int, ...] = (15, 30)
DEFAULT_MIN_APPEARANCE_RATE = 0.002
DEFAULT_CV_FOLDS = 5

COUNTER_RIDGE_ALPHA = 2000.0
COUNTER_ALS_RANK = 4
COUNTER_ALS_REG = 10.0

SYNERGY_RIDGE_ALPHA = 25.0
SYNERGY_ALS_RANK = 8
SYNERGY_ALS_REG = 2.5


@dataclass(slots=True)
class MatchupTrainingConfig:
    """Explicit training data selection, outlier filtering, and regularization settings."""

    matchup_ranks: tuple[str, ...] = DEFAULT_MATCHUP_RANKS
    matchup_days: tuple[int, ...] = DEFAULT_MATCHUP_DAYS
    subhero_ranks: tuple[str, ...] = DEFAULT_SUBHERO_RANKS
    subhero_days: tuple[int, ...] = DEFAULT_SUBHERO_DAYS
    min_appearance_rate: float = DEFAULT_MIN_APPEARANCE_RATE
    max_abs_lift: float = MAX_MATCHUP_LIFT
    cv_folds: int = DEFAULT_CV_FOLDS
    counter_ridge_alpha: float = COUNTER_RIDGE_ALPHA
    counter_als_rank: int = COUNTER_ALS_RANK
    counter_als_reg: float = COUNTER_ALS_REG
    synergy_ridge_alpha: float = SYNERGY_RIDGE_ALPHA
    synergy_als_rank: int = SYNERGY_ALS_RANK
    synergy_als_reg: float = SYNERGY_ALS_REG

    def to_dict(self) -> dict[str, Any]:
        return {
            "matchup_ranks": list(self.matchup_ranks),
            "matchup_days": [int(d) for d in self.matchup_days],
            "subhero_ranks": list(self.subhero_ranks),
            "subhero_days": [int(d) for d in self.subhero_days],
            "min_appearance_rate": self.min_appearance_rate,
            "max_abs_lift": self.max_abs_lift,
            "cv_folds": int(self.cv_folds),
            "counter_params": {
                "ridge_alpha": self.counter_ridge_alpha,
                "als_rank": int(self.counter_als_rank),
                "als_reg": self.counter_als_reg,
            },
            "synergy_params": {
                "ridge_alpha": self.synergy_ridge_alpha,
                "als_rank": int(self.synergy_als_rank),
                "als_reg": self.synergy_als_reg,
            },
        }


@dataclass(slots=True)
class MatchupModelReport:
    """Training diagnostics and output file paths for hero matchup models."""

    hero_count: int = 0
    counter_observed_edges: int = 0
    synergy_observed_edges: int = 0
    counter_metrics: dict[str, float] = field(default_factory=dict)
    synergy_metrics: dict[str, float] = field(default_factory=dict)
    training_config: dict[str, Any] = field(default_factory=dict)
    data_freshness: dict[str, Any] = field(default_factory=dict)
    output_files: list[Path] = field(default_factory=list)


def _read_table(paths: ProjectPaths, name: str) -> pd.DataFrame:
    pq = paths.processed_dir / f"{name}.parquet"
    csv = paths.processed_dir / f"{name}.csv"
    if pq.exists():
        return pd.read_parquet(pq)
    if csv.exists():
        return pd.read_csv(csv)
    return pd.DataFrame()


def _build_kit_features(heroes_df: pd.DataFrame) -> tuple[list[int], np.ndarray]:
    """Encode hero roles, lanes, specialities, skill tags, and ability bars into dense vectors."""
    ordered = heroes_df.sort_values("hero_id").drop_duplicates(subset=["hero_id"])
    hero_ids = [int(x) for x in ordered["hero_id"].tolist()]
    n = len(hero_ids)
    if n == 0:
        return [], np.zeros((0, 1), dtype=np.float64)

    blocks: list[np.ndarray] = []
    for col in ("roles", "lanes", "speciality", "skill_tags"):
        if col not in ordered.columns:
            continue
        tokens = sorted(
            {
                tok.strip().lower()
                for raw in ordered[col].fillna("").astype(str)
                for tok in raw.split("|")
                if tok.strip()
            }
        )
        if not tokens:
            continue
        tok_idx = {t: idx for idx, t in enumerate(tokens)}
        mat = np.zeros((n, len(tokens)), dtype=np.float64)
        for row_i, raw in enumerate(ordered[col].fillna("").astype(str)):
            for tok in raw.split("|"):
                t = tok.strip().lower()
                if t in tok_idx:
                    mat[row_i, tok_idx[t]] = 1.0
        blocks.append(mat)

    num_cols = [
        c
        for c in (
            "difficulty",
            "ability_durability",
            "ability_offense",
            "ability_control",
            "ability_difficulty",
        )
        if c in ordered.columns
    ]
    if num_cols:
        num_df = ordered[num_cols].apply(pd.to_numeric, errors="coerce")
        num_df = num_df.fillna(num_df.mean()).fillna(0.0)
        vals = num_df.to_numpy(dtype=np.float64)
        std = vals.std(axis=0)
        std[std < 1e-9] = 1.0
        vals = (vals - vals.mean(axis=0)) / std
        blocks.append(vals)

    if not blocks:
        return hero_ids, np.eye(n, dtype=np.float64)

    raw_x = np.hstack(blocks)
    # Compact SVD projection for stable bilinear Ridge interactions.
    u, s, _ = np.linalg.svd(raw_x - raw_x.mean(axis=0), full_matrices=False)
    k = min(12, raw_x.shape[1], max(1, n - 1))
    x_proj = u[:, :k] * s[:k]
    col_std = x_proj.std(axis=0)
    col_std[col_std < 1e-9] = 1.0
    x_proj = x_proj / col_std
    return hero_ids, x_proj


def _pair_design(x_proj: np.ndarray, idx_a: np.ndarray, idx_b: np.ndarray) -> np.ndarray:
    """Build bilinear design matrix [1, x_a, x_b, vec(x_a * x_b^T)] for vector pairs."""
    xa = x_proj[idx_a]
    xb = x_proj[idx_b]
    outer = (xa[:, :, None] * xb[:, None, :]).reshape(len(idx_a), -1)
    ones = np.ones((len(idx_a), 1), dtype=np.float64)
    return np.hstack([ones, xa, xb, outer])


def _split_observed_edges(
    obs: dict[tuple[int, int], float],
    val_fraction: float = 0.15,
    seed: int = 123,
) -> tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]:
    """Group split raw observed edges by unordered hero pair to prevent mirrored leakage."""
    unique_unordered = sorted({(min(a, b), max(a, b)) for a, b in obs})
    if len(unique_unordered) < 10:
        return dict(obs), {}
    rng_split = np.random.default_rng(seed)
    perm = rng_split.permutation(len(unique_unordered))
    val_count = max(1, int(len(unique_unordered) * val_fraction))
    val_set = {unique_unordered[i] for i in perm[:val_count]}
    train_obs = {
        k: v for k, v in obs.items() if (min(k[0], k[1]), max(k[0], k[1])) not in val_set
    }
    val_obs = {
        k: v for k, v in obs.items() if (min(k[0], k[1]), max(k[0], k[1])) in val_set
    }
    return train_obs, val_obs


def _kfold_observed_edges(
    obs: dict[tuple[int, int], float],
    folds: int = DEFAULT_CV_FOLDS,
    seed: int = 123,
) -> list[tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]]:
    """Build K unordered-pair-grouped CV splits to prevent mirrored-pair leakage."""
    unique_unordered = sorted({(min(a, b), max(a, b)) for a, b in obs})
    if folds < 2 or len(unique_unordered) < folds:
        tr, va = _split_observed_edges(obs, val_fraction=0.15, seed=seed)
        return [(tr, va)] if (tr and va) else []
    rng_split = np.random.default_rng(seed)
    perm = rng_split.permutation(len(unique_unordered))
    fold_indices = np.array_split(perm, folds)
    splits: list[tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]] = []
    for idx_arr in fold_indices:
        val_set = {unique_unordered[i] for i in idx_arr.tolist()}
        train_obs = {
            k: v for k, v in obs.items() if (min(k[0], k[1]), max(k[0], k[1])) not in val_set
        }
        val_obs = {
            k: v for k, v in obs.items() if (min(k[0], k[1]), max(k[0], k[1])) in val_set
        }
        if train_obs and val_obs:
            splits.append((train_obs, val_obs))
    return splits


def _fit_hybrid_model(
    x_proj: np.ndarray,
    obs: dict[tuple[int, int], float],
    relations_df: pd.DataFrame,
    id_to_idx: dict[int, int],
    *,
    symmetric: bool,
    ridge_alpha: float = 25.0,
    als_rank: int = 8,
    als_reg: float = 2.5,
    als_iters: int = 12,
    cv_folds: int = 1,
) -> tuple[np.ndarray, np.ndarray, dict[str, float]]:
    """Fit kit-bilinear Ridge + ALS latent residual model and compute held-out metrics."""
    n_heroes = x_proj.shape[0]
    if n_heroes == 0:
        zeros = np.zeros((0, 0), dtype=np.float64)
        return zeros, zeros, {"observed_edges": 0.0, "val_rmse": 0.0, "baseline_rmse": 0.0}

    def _fit_on(
        subset: list[tuple[int, int, float, float]],
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        idx_a = np.array([p[0] for p in subset], dtype=np.int64)
        idx_b = np.array([p[1] for p in subset], dtype=np.int64)
        y = np.array([p[2] for p in subset], dtype=np.float64)
        w = np.array([p[3] for p in subset], dtype=np.float64)

        z = _pair_design(x_proj, idx_a, idx_b)
        zw = z * w[:, None]
        reg = np.eye(z.shape[1], dtype=np.float64) * ridge_alpha
        reg[0, 0] = 1e-6
        theta = np.linalg.solve(zw.T @ z + reg, zw.T @ y)

        y_kit = z @ theta
        res = y - y_kit

        r = min(als_rank, max(2, n_heroes // 4))
        rng = np.random.default_rng(42)
        u_mat = rng.normal(0.0, 0.02, size=(n_heroes, r))
        v_mat = u_mat.copy() if symmetric else rng.normal(0.0, 0.02, size=(n_heroes, r))

        by_a: dict[int, list[tuple[int, float, float]]] = {}
        by_b: dict[int, list[tuple[int, float, float]]] = {}
        for a, b, rv, wv in zip(
            idx_a.tolist(), idx_b.tolist(), res.tolist(), w.tolist(), strict=True
        ):
            by_a.setdefault(a, []).append((b, rv, wv))
            by_b.setdefault(b, []).append((a, rv, wv))

        eye_r = np.eye(r, dtype=np.float64) * als_reg
        for _ in range(als_iters):
            for a, edge_list in by_a.items():
                bs = np.array([o[0] for o in edge_list], dtype=np.int64)
                rs = np.array([o[1] for o in edge_list], dtype=np.float64)
                ws = np.array([o[2] for o in edge_list], dtype=np.float64)
                vb = v_mat[bs]
                vbw = vb * ws[:, None]
                u_mat[a] = np.linalg.solve(vbw.T @ vb + eye_r, vbw.T @ rs)
            if symmetric:
                v_mat = u_mat.copy()
            else:
                for b, edge_list in by_b.items():
                    as_ = np.array([o[0] for o in edge_list], dtype=np.int64)
                    rs = np.array([o[1] for o in edge_list], dtype=np.float64)
                    ws = np.array([o[2] for o in edge_list], dtype=np.float64)
                    ua = u_mat[as_]
                    v_mat[b] = np.linalg.solve(
                        (ua * ws[:, None]).T @ ua + eye_r, (ua * ws[:, None]).T @ rs
                    )

        return theta, u_mat, v_mat

    # Split strictly on raw observed edges; augment training split only (zero val leakage).
    metrics: dict[str, float] = {"observed_edges": float(len(obs))}
    cv_splits = (
        _kfold_observed_edges(obs, folds=cv_folds)
        if cv_folds >= 2
        else [(*_split_observed_edges(obs),)]
    )
    all_preds: list[np.ndarray] = []
    all_y: list[np.ndarray] = []
    all_base: list[np.ndarray] = []
    for train_obs, val_obs in cv_splits:
        if not train_obs or not val_obs:
            continue
        train_pairs = _build_training_list(
            train_obs, relations_df, id_to_idx, is_synergy=symmetric
        )
        if not train_pairs:
            continue
        val_pairs = [(a, b, val, 1.0) for (a, b), val in val_obs.items()]
        theta_cv, u_cv, v_cv = _fit_on(train_pairs)
        va = np.array([p[0] for p in val_pairs], dtype=np.int64)
        vb = np.array([p[1] for p in val_pairs], dtype=np.int64)
        vy = np.array([p[2] for p in val_pairs], dtype=np.float64)
        preds_cv = _pair_design(x_proj, va, vb) @ theta_cv + np.sum(
            u_cv[va] * v_cv[vb], axis=1
        )
        preds_cv = np.clip(preds_cv, -MAX_MATCHUP_LIFT, MAX_MATCHUP_LIFT)
        train_mean = float(np.mean(list(train_obs.values())))
        all_preds.append(preds_cv)
        all_y.append(vy)
        all_base.append(np.full_like(vy, train_mean))

    if all_preds:
        preds_cat = np.concatenate(all_preds)
        y_cat = np.concatenate(all_y)
        base_cat = np.concatenate(all_base)
        metrics["val_rmse"] = round(float(np.sqrt(np.mean((preds_cat - y_cat) ** 2))), 6)
        metrics["val_mae"] = round(float(np.mean(np.abs(preds_cat - y_cat))), 6)
        metrics["baseline_rmse"] = round(float(np.sqrt(np.mean((y_cat - base_cat) ** 2))), 6)
        nonzero = np.abs(y_cat) > 1e-5
        if np.any(nonzero):
            metrics["sign_accuracy"] = round(
                float(np.mean(np.sign(preds_cat[nonzero]) == np.sign(y_cat[nonzero]))), 4
            )

    full_pairs = _build_training_list(obs, relations_df, id_to_idx, is_synergy=symmetric)
    if not full_pairs:
        zeros = np.zeros((n_heroes, n_heroes), dtype=np.float64)
        return zeros, zeros, {"observed_edges": 0.0, "val_rmse": 0.0, "baseline_rmse": 0.0}

    theta_full, u_full, v_full = _fit_on(full_pairs)
    all_a = np.repeat(np.arange(n_heroes, dtype=np.int64), n_heroes)
    all_b = np.tile(np.arange(n_heroes, dtype=np.int64), n_heroes)
    kit_flat = _pair_design(x_proj, all_a, all_b) @ theta_full
    kit_mat = kit_flat.reshape(n_heroes, n_heroes)
    full_mat = np.clip(kit_mat + (u_full @ v_full.T), -MAX_MATCHUP_LIFT, MAX_MATCHUP_LIFT)
    np.fill_diagonal(full_mat, 0.0)
    if symmetric:
        full_mat = 0.5 * (full_mat + full_mat.T)
    return full_mat, kit_mat, metrics


def _collect_observed_edges(
    paths: ProjectPaths,
    id_to_idx: dict[int, int],
    config: MatchupTrainingConfig | None = None,
) -> tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]:
    """Aggregate clean observed counter (match_type=0) and synergy (match_type=1) edges."""
    cfg = config or MatchupTrainingConfig()
    matchup_ranks = {r.strip().lower() for r in cfg.matchup_ranks if r.strip()}
    matchup_days = {int(d) for d in cfg.matchup_days}
    subhero_ranks = {r.strip().lower() for r in cfg.subhero_ranks if r.strip()}
    subhero_days = {int(d) for d in cfg.subhero_days}

    counter_acc: dict[tuple[int, int], list[float]] = {}
    synergy_acc: dict[tuple[int, int], list[float]] = {}

    matchups_df = _read_table(paths, "hero_matchups")
    if not matchups_df.empty:
        for row in matchups_df.itertuples(index=False):
            hid = getattr(row, "hero_id", None)
            tid = getattr(row, "target_hero_id", None)
            lift = getattr(row, "increase_win_rate", None)
            rel = str(getattr(row, "relation_type", ""))
            rank_raw = str(getattr(row, "rank_tier", "")).strip().lower()
            days_raw = getattr(row, "days_window", None)
            app_raw = getattr(row, "appearance_rate", None)
            if pd.isna(hid) or pd.isna(tid) or pd.isna(lift):
                continue
            if matchup_ranks and rank_raw and rank_raw not in matchup_ranks:
                continue
            if matchup_days and days_raw is not None and not pd.isna(days_raw):
                if int(days_raw) not in matchup_days:
                    continue
            if app_raw is not None and not pd.isna(app_raw):
                if float(app_raw) < cfg.min_appearance_rate:
                    continue
            raw_lift = float(lift)
            # Reject extreme small-sample anomalies rather than clipping to a fake ±0.15 ceiling.
            if abs(raw_lift) > cfg.max_abs_lift:
                continue
            a, b = int(hid), int(tid)
            if a not in id_to_idx or b not in id_to_idx or a == b:
                continue
            if "synergy" in rel:
                synergy_acc.setdefault((id_to_idx[a], id_to_idx[b]), []).append(raw_lift)
            else:
                counter_acc.setdefault((id_to_idx[a], id_to_idx[b]), []).append(raw_lift)

    sub_df = _read_table(paths, "hero_rank_subheroes")
    if not sub_df.empty:
        for row in sub_df.itertuples(index=False):
            hid = getattr(row, "hero_id", None)
            sid = getattr(row, "sub_hero_id", None)
            lift = getattr(row, "increase_win_rate", None)
            rank_raw = str(getattr(row, "rank_tier", "")).strip().lower()
            days_raw = getattr(row, "days_window", None)
            if pd.isna(hid) or pd.isna(sid) or pd.isna(lift):
                continue
            if subhero_ranks and rank_raw and rank_raw not in subhero_ranks:
                continue
            if subhero_days and days_raw is not None and not pd.isna(days_raw):
                if int(days_raw) not in subhero_days:
                    continue
            raw_lift = float(lift)
            if abs(raw_lift) > cfg.max_abs_lift:
                continue
            a, b = int(hid), int(sid)
            if a in id_to_idx and b in id_to_idx and a != b:
                counter_acc.setdefault((id_to_idx[a], id_to_idx[b]), []).append(raw_lift)

    counter_obs = {k: float(np.mean(v)) for k, v in counter_acc.items()}
    synergy_obs = {k: float(np.mean(v)) for k, v in synergy_acc.items()}
    return counter_obs, synergy_obs


def _read_checkpoint_date(path: Path) -> str:
    if not path.exists():
        return ""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return ""
    if isinstance(data, dict):
        return str(data.get("snapshot_date") or "").strip()
    return ""


def _collect_data_freshness(
    paths: ProjectPaths,
    matchups_df: pd.DataFrame,
    rank_stats_df: pd.DataFrame,
    total_hero_count: int,
) -> dict[str, Any]:
    """Capture true source snapshot dates and patch context for honest Trust-tab aging."""
    matchups_date = ""
    matchups_hero_count = 0
    if not matchups_df.empty:
        if "snapshot_date" in matchups_df.columns:
            dates = sorted(
                {str(d).strip() for d in matchups_df["snapshot_date"].dropna() if str(d).strip()}
            )
            matchups_date = dates[-1] if dates else ""
        if "hero_id" in matchups_df.columns:
            matchups_hero_count = int(matchups_df["hero_id"].dropna().nunique())
    if not matchups_date:
        matchups_date = _read_checkpoint_date(paths.raw_matchups_dir / "latest" / "checkpoint.json")

    rank_stats_date = ""
    if not rank_stats_df.empty and "snapshot_date" in rank_stats_df.columns:
        dates = sorted(
            {str(d).strip() for d in rank_stats_df["snapshot_date"].dropna() if str(d).strip()}
        )
        rank_stats_date = dates[-1] if dates else ""
    if not rank_stats_date:
        rank_stats_date = _read_checkpoint_date(paths.raw_daily_dir / "latest" / "checkpoint.json")

    latest_patch_title = ""
    latest_patch_iso = ""
    rf_path = paths.processed_dir / "reference_freshness.json"
    if rf_path.exists():
        try:
            rf = json.loads(rf_path.read_text(encoding="utf-8"))
            patch = rf.get("latest_official_patch") if isinstance(rf, dict) else None
            if isinstance(patch, dict):
                latest_patch_title = str(patch.get("title") or "").strip()
                latest_patch_iso = str(patch.get("published_at_iso") or "").strip()
        except (OSError, json.JSONDecodeError):
            pass

    if not latest_patch_title:
        patches_df = _read_table(paths, "official_patches")
        if not patches_df.empty and "published_at_iso" in patches_df.columns:
            ordered = patches_df.sort_values("published_at_iso", ascending=False)
            top = ordered.iloc[0]
            latest_patch_title = str(top.get("title") or "").strip()
            latest_patch_iso = str(top.get("published_at_iso") or "").strip()

    patch_date = latest_patch_iso[:10] if len(latest_patch_iso) >= 10 else ""
    is_stale_vs_patch = bool(matchups_date and patch_date and matchups_date < patch_date)

    return {
        "matchups_snapshot_date": matchups_date,
        "rank_stats_snapshot_date": rank_stats_date,
        "latest_patch_title": latest_patch_title,
        "latest_patch_published_iso": latest_patch_iso,
        "matchups_hero_count": matchups_hero_count,
        "total_hero_count": int(total_hero_count),
        "is_stale_vs_patch": is_stale_vs_patch,
    }


def _build_training_list(
    obs: dict[tuple[int, int], float],
    relations_df: pd.DataFrame,
    id_to_idx: dict[int, int],
    *,
    is_synergy: bool,
) -> list[tuple[int, int, float, float]]:
    pairs: list[tuple[int, int, float, float]] = [
        (a, b, val, 1.0) for (a, b), val in obs.items()
    ]
    # Add mirrored direction where missing (antisymmetric for counters, symmetric for synergy).
    for (a, b), val in obs.items():
        if (b, a) not in obs:
            mirrored = val if is_synergy else -val * 0.85
            pairs.append((b, a, mirrored, 0.75))

    # Add official hero_relations as soft priors where direct BI stats are absent.
    if not relations_df.empty:
        for row in relations_df.itertuples(index=False):
            a_id = int(row.hero_id)
            b_id = int(row.target_hero_id)
            rel = str(row.relation_type)
            if a_id not in id_to_idx or b_id not in id_to_idx or a_id == b_id:
                continue
            ia, ib = id_to_idx[a_id], id_to_idx[b_id]
            if is_synergy and rel == "assist" and (ia, ib) not in obs:
                pairs.append((ia, ib, 0.015, 0.35))
            elif not is_synergy and rel in ("strong", "weak") and (ia, ib) not in obs:
                prior = 0.018 if rel == "strong" else -0.018
                pairs.append((ia, ib, prior, 0.35))
    return pairs


def build_matchup_matrices(
    paths: ProjectPaths,
    config: MatchupTrainingConfig | None = None,
) -> MatchupModelReport:
    """Train hybrid kit+latent models and export full counter & synergy matrices."""
    paths.ensure_base_dirs()
    cfg = config or MatchupTrainingConfig()
    heroes_df = _read_table(paths, "heroes")
    if heroes_df.empty:
        return MatchupModelReport()

    relations_df = _read_table(paths, "hero_relations")
    matchups_df = _read_table(paths, "hero_matchups")
    rank_stats_df = _read_table(paths, "hero_rank_stats")
    hero_ids, x_proj = _build_kit_features(heroes_df)
    id_to_idx = {hid: idx for idx, hid in enumerate(hero_ids)}
    name_by_id = dict(
        zip(
            heroes_df["hero_id"].astype(int),
            heroes_df["name"].fillna("").astype(str),
            strict=True,
        )
    )

    counter_obs, synergy_obs = _collect_observed_edges(paths, id_to_idx, config=cfg)

    counter_pred, _, counter_metrics = _fit_hybrid_model(
        x_proj,
        counter_obs,
        relations_df,
        id_to_idx,
        symmetric=False,
        ridge_alpha=cfg.counter_ridge_alpha,
        als_rank=cfg.counter_als_rank,
        als_reg=cfg.counter_als_reg,
        cv_folds=cfg.cv_folds,
    )
    synergy_pred, _, synergy_metrics = _fit_hybrid_model(
        x_proj,
        synergy_obs,
        relations_df,
        id_to_idx,
        symmetric=True,
        ridge_alpha=cfg.synergy_ridge_alpha,
        als_rank=cfg.synergy_als_rank,
        als_reg=cfg.synergy_als_reg,
        cv_folds=cfg.cv_folds,
    )

    counter_rows: list[dict[str, Any]] = []
    synergy_rows: list[dict[str, Any]] = []
    n = len(hero_ids)
    for i in range(n):
        hid_a = hero_ids[i]
        name_a = name_by_id.get(hid_a, f"hero_{hid_a}")
        for j in range(n):
            if i == j:
                continue
            hid_b = hero_ids[j]
            name_b = name_by_id.get(hid_b, f"hero_{hid_b}")

            c_obs = counter_obs.get((i, j))
            c_pred = float(counter_pred[i, j])
            c_final = float(c_obs) if c_obs is not None else c_pred
            counter_rows.append(
                {
                    "hero_id": hid_a,
                    "hero_name": name_a,
                    "opponent_id": hid_b,
                    "opponent_name": name_b,
                    "counter_score": round(c_final, 6),
                    "observed_lift": round(float(c_obs), 6) if c_obs is not None else np.nan,
                    "predicted_lift": round(c_pred, 6),
                    "source": "observed" if c_obs is not None else "model_predicted",
                }
            )

            s_obs = synergy_obs.get((i, j))
            if s_obs is None:
                s_obs = synergy_obs.get((j, i))
            s_pred = float(synergy_pred[i, j])
            s_final = float(s_obs) if s_obs is not None else s_pred
            synergy_rows.append(
                {
                    "hero_id": hid_a,
                    "hero_name": name_a,
                    "ally_id": hid_b,
                    "ally_name": name_b,
                    "synergy_score": round(s_final, 6),
                    "observed_lift": round(float(s_obs), 6) if s_obs is not None else np.nan,
                    "predicted_lift": round(s_pred, 6),
                    "source": "observed" if s_obs is not None else "model_predicted",
                }
            )

    counter_df = pd.DataFrame(counter_rows)
    synergy_df = pd.DataFrame(synergy_rows)

    staging = paths.analytics_dir / ".staging"
    staging.mkdir(parents=True, exist_ok=True)
    output_files: list[Path] = []
    output_files.extend(
        _save_table(counter_df, staging, paths.analytics_dir, "counter_matrix_base")
    )
    output_files.extend(
        _save_table(synergy_df, staging, paths.analytics_dir, "synergy_matrix_base")
    )

    training_config = cfg.to_dict()
    data_freshness = _collect_data_freshness(paths, matchups_df, rank_stats_df, n)
    metrics_payload = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "hero_count": n,
        "total_directed_pairs": len(counter_df),
        "counter_model": counter_metrics,
        "synergy_model": synergy_metrics,
        "training_config": training_config,
        "data_freshness": data_freshness,
    }
    metrics_stage = staging / "model_metrics.json"
    metrics_stage.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")
    metrics_target = paths.analytics_dir / "model_metrics.json"
    metrics_stage.replace(metrics_target)
    output_files.append(metrics_target)

    for leftover in staging.glob("*"):
        leftover.unlink(missing_ok=True)
    staging.rmdir()

    return MatchupModelReport(
        hero_count=n,
        counter_observed_edges=len(counter_obs),
        synergy_observed_edges=len(synergy_obs),
        counter_metrics=counter_metrics,
        synergy_metrics=synergy_metrics,
        training_config=training_config,
        data_freshness=data_freshness,
        output_files=output_files,
    )
