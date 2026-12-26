"""Zero-dependency M4 hybrid blend (L-BFGS + MNAR censoring + GBDT) for matchup matrices."""

from __future__ import annotations

import json
import time
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from mlbb_ds.analytics.matchup_features import (
    build_lean_kit_features,
    build_relation_priors,
    build_rich_static_features,
)
from mlbb_ds.analytics.matchup_solvers import fit_hybrid_lbfgs_matrix, fit_predict_gbdt_matrix
from mlbb_ds.analytics.tier_list import _save_table
from mlbb_ds.config import ProjectPaths

MAX_MATCHUP_LIFT = 0.15
DEFAULT_MATCHUP_RANKS: tuple[str, ...] = ("mythic", "honor", "glory")
DEFAULT_MATCHUP_DAYS: tuple[int, ...] = (30,)
DEFAULT_SUBHERO_RANKS: tuple[str, ...] = ("mythic",)
DEFAULT_SUBHERO_DAYS: tuple[int, ...] = (30,)
DEFAULT_SUBHERO_WEIGHT = 0.25
DEFAULT_MIN_APPEARANCE_RATE = 0.002
DEFAULT_CV_FOLDS = 5
DEFAULT_SEED = 123

# Production M4 tuned hyperparameters (5-fold unordered-pair CV verified).
COUNTER_RIDGE_ALPHA = 2000.0
COUNTER_LATENT_RANK = 6
COUNTER_LATENT_REG = 0.02
COUNTER_CENSOR_LAMBDA = 0.20
COUNTER_BLEND_WEIGHT = 0.60  # w * M2-old+sub + (1 - w) * M3-nocrv

SYNERGY_RIDGE_ALPHA = 300.0
SYNERGY_LATENT_RANK = 8
SYNERGY_LATENT_REG = 0.02
SYNERGY_CENSOR_LAMBDA = 0.50
SYNERGY_BLEND_WEIGHT = 0.65  # w * M2-rich + (1 - w) * M3-nocrv

GBDT_N_ESTIMATORS = 90
GBDT_MAX_DEPTH = 3
GBDT_LEARNING_RATE = 0.05
GBDT_REG_LAMBDA = 25.0
GBDT_MIN_CHILD_WEIGHT = 18.0


@dataclass(slots=True)
class MatchupTrainingConfig:
    """Explicit training data selection, outlier filtering, and M4 blend settings."""

    matchup_ranks: tuple[str, ...] = DEFAULT_MATCHUP_RANKS
    matchup_days: tuple[int, ...] = DEFAULT_MATCHUP_DAYS
    subhero_ranks: tuple[str, ...] = DEFAULT_SUBHERO_RANKS
    subhero_days: tuple[int, ...] = DEFAULT_SUBHERO_DAYS
    subhero_weight: float = DEFAULT_SUBHERO_WEIGHT
    min_appearance_rate: float = DEFAULT_MIN_APPEARANCE_RATE
    max_abs_lift: float = MAX_MATCHUP_LIFT
    cv_folds: int = DEFAULT_CV_FOLDS
    seed: int = DEFAULT_SEED
    counter_ridge_alpha: float = COUNTER_RIDGE_ALPHA
    counter_latent_rank: int = COUNTER_LATENT_RANK
    counter_latent_reg: float = COUNTER_LATENT_REG
    counter_censor_lambda: float = COUNTER_CENSOR_LAMBDA
    counter_blend_weight: float = COUNTER_BLEND_WEIGHT
    synergy_ridge_alpha: float = SYNERGY_RIDGE_ALPHA
    synergy_latent_rank: int = SYNERGY_LATENT_RANK
    synergy_latent_reg: float = SYNERGY_LATENT_REG
    synergy_censor_lambda: float = SYNERGY_CENSOR_LAMBDA
    synergy_blend_weight: float = SYNERGY_BLEND_WEIGHT
    gbdt_n_estimators: int = GBDT_N_ESTIMATORS
    gbdt_max_depth: int = GBDT_MAX_DEPTH
    gbdt_learning_rate: float = GBDT_LEARNING_RATE
    gbdt_reg_lambda: float = GBDT_REG_LAMBDA
    gbdt_min_child_weight: float = GBDT_MIN_CHILD_WEIGHT

    def to_dict(self) -> dict[str, Any]:
        return {
            "architecture": "m4_static_blend_v1",
            "matchup_ranks": list(self.matchup_ranks),
            "matchup_days": [int(d) for d in self.matchup_days],
            "subhero_ranks": list(self.subhero_ranks),
            "subhero_days": [int(d) for d in self.subhero_days],
            "subhero_weight": self.subhero_weight,
            "min_appearance_rate": self.min_appearance_rate,
            "max_abs_lift": self.max_abs_lift,
            "cv_folds": int(self.cv_folds),
            "seed": int(self.seed),
            "counter_params": {
                "features": "lean_static_31_svd12+mythic30_sub+gbdt_rich102",
                "ridge_alpha": self.counter_ridge_alpha,
                "latent_rank": int(self.counter_latent_rank),
                "latent_reg": self.counter_latent_reg,
                "censor_lambda": self.counter_censor_lambda,
                "blend_weight": self.counter_blend_weight,
            },
            "synergy_params": {
                "features": "rich_static_102_svd14+gbdt_rich102",
                "ridge_alpha": self.synergy_ridge_alpha,
                "latent_rank": int(self.synergy_latent_rank),
                "latent_reg": self.synergy_latent_reg,
                "censor_lambda": self.synergy_censor_lambda,
                "blend_weight": self.synergy_blend_weight,
            },
            "gbdt_params": {
                "n_estimators": int(self.gbdt_n_estimators),
                "max_depth": int(self.gbdt_max_depth),
                "learning_rate": self.gbdt_learning_rate,
                "reg_lambda": self.gbdt_reg_lambda,
                "min_child_weight": self.gbdt_min_child_weight,
            },
        }


@dataclass(slots=True)
class MatchupModelReport:
    """Training diagnostics and output file paths for hero matchup models."""

    hero_count: int = 0
    counter_observed_edges: int = 0
    synergy_observed_edges: int = 0
    counter_metrics: dict[str, Any] = field(default_factory=dict)
    synergy_metrics: dict[str, Any] = field(default_factory=dict)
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
    """Backward-compatible wrapper for lean static kit SVD features."""
    return build_lean_kit_features(heroes_df, max_k=12)


def _pair_design(x_proj: np.ndarray, idx_a: np.ndarray, idx_b: np.ndarray) -> np.ndarray:
    """Legacy bilinear design matrix [1, x_a, x_b, vec(x_a * x_b^T)]."""
    xa = x_proj[idx_a]
    xb = x_proj[idx_b]
    outer = (xa[:, :, None] * xb[:, None, :]).reshape(len(idx_a), -1)
    ones = np.ones((len(idx_a), 1), dtype=np.float64)
    return np.hstack([ones, xa, xb, outer])


def _spearman_corr(a: np.ndarray, b: np.ndarray) -> float:
    if len(a) < 2:
        return 0.0
    ra = pd.Series(a).rank(method="average").to_numpy(dtype=np.float64)
    rb = pd.Series(b).rank(method="average").to_numpy(dtype=np.float64)
    if ra.std() < 1e-12 or rb.std() < 1e-12:
        return 0.0
    return float(np.corrcoef(ra, rb)[0, 1])


def _per_hero_top5_metrics(
    a_idx: np.ndarray,
    b_idx: np.ndarray,
    y_true: np.ndarray,
    y_pred: np.ndarray,
    *,
    min_edges: int = 3,
    k: int = 5,
) -> tuple[float, float, int]:
    """Compute mean per-hero Spearman rho and NDCG@k over heroes with >= min_edges val pairs."""
    by_hero: dict[int, list[tuple[float, float]]] = defaultdict(list)
    for a, _b, yt, yp in zip(
        a_idx.tolist(), b_idx.tolist(), y_true.tolist(), y_pred.tolist(), strict=True
    ):
        by_hero[a].append((yt, yp))
    rhos: list[float] = []
    ndcgs: list[float] = []
    for items in by_hero.values():
        if len(items) < min_edges:
            continue
        yt = np.array([t[0] for t in items], dtype=np.float64)
        yp = np.array([t[1] for t in items], dtype=np.float64)
        rho = _spearman_corr(yt, yp)
        if np.isfinite(rho):
            rhos.append(rho)
        rel = yt - yt.min()
        if float(rel.max()) > 1e-12:
            top_n = min(k, len(rel))
            disc = 1.0 / np.log2(np.arange(2, top_n + 2, dtype=np.float64))
            pred_ord = np.argsort(-yp)[:top_n]
            ideal_ord = np.argsort(-rel)[:top_n]
            idcg = float(np.sum(rel[ideal_ord] * disc))
            if idcg > 1e-12:
                ndcgs.append(float(np.sum(rel[pred_ord] * disc)) / idcg)
    return (
        round(float(np.mean(rhos)), 4) if rhos else 0.0,
        round(float(np.mean(ndcgs)), 4) if ndcgs else 0.0,
        len(rhos),
    )


def _compute_regression_metrics(
    a_idx: np.ndarray,
    b_idx: np.ndarray,
    y_true: np.ndarray,
    y_pred: np.ndarray,
    base_pred: np.ndarray,
) -> dict[str, float]:
    rmse = float(np.sqrt(np.mean((y_pred - y_true) ** 2)))
    mae = float(np.mean(np.abs(y_pred - y_true)))
    base_rmse = float(np.sqrt(np.mean((y_true - base_pred) ** 2)))
    rho = _spearman_corr(y_true, y_pred)
    nz = np.abs(y_true) > 1e-5
    sign_acc = float(np.mean(np.sign(y_pred[nz]) == np.sign(y_true[nz]))) if np.any(nz) else 0.0
    h_rho, h_ndcg, n_h = _per_hero_top5_metrics(a_idx, b_idx, y_true, y_pred)
    return {
        "val_rmse": round(rmse, 6),
        "val_mae": round(mae, 6),
        "baseline_rmse": round(base_rmse, 6),
        "sign_accuracy": round(sign_acc, 4),
        "spearman_rho": round(rho, 4),
        "hero_top5_rho": h_rho,
        "hero_top5_ndcg5": h_ndcg,
        "hero_top5_n_heroes": float(n_h),
    }


def _unobserved_distribution(
    pred_mat: np.ndarray, obs: dict[tuple[int, int], float], *, symmetric: bool
) -> dict[str, float]:
    n = pred_mat.shape[0]
    vals: list[float] = []
    for a in range(n):
        for b in range(n):
            if a == b:
                continue
            if (a, b) in obs or (symmetric and (b, a) in obs):
                continue
            vals.append(float(pred_mat[a, b]))
    if not vals:
        return {"count": 0.0}
    arr = np.array(vals, dtype=np.float64)
    pcts = np.percentile(arr, [0, 1, 5, 50, 95, 99, 100])
    return {
        "count": float(len(arr)),
        "mean": round(float(arr.mean()), 6),
        "std": round(float(arr.std()), 6),
        "min": round(float(pcts[0]), 6),
        "p01": round(float(pcts[1]), 6),
        "p05": round(float(pcts[2]), 6),
        "median": round(float(pcts[3]), 6),
        "p95": round(float(pcts[4]), 6),
        "p99": round(float(pcts[5]), 6),
        "max": round(float(pcts[6]), 6),
        "gt_0_05_count": float(np.sum(np.abs(arr) > 0.05)),
        "gt_0_10_count": float(np.sum(np.abs(arr) > 0.10)),
    }


def _split_observed_edges(
    obs: dict[tuple[int, int], float],
    val_fraction: float = 0.15,
    seed: int = DEFAULT_SEED,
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
    val_obs = {k: v for k, v in obs.items() if (min(k[0], k[1]), max(k[0], k[1])) in val_set}
    return train_obs, val_obs


def _kfold_observed_edges(
    obs: dict[tuple[int, int], float],
    folds: int = DEFAULT_CV_FOLDS,
    seed: int = DEFAULT_SEED,
) -> list[tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]]:
    """Build K unordered-pair-grouped CV splits to prevent mirrored-pair leakage."""
    unique_unordered = sorted({(min(a, b), max(a, b)) for a, b in obs})
    if folds < 2 or len(unique_unordered) < folds:
        tr, va = _split_observed_edges(obs, val_fraction=0.15, seed=seed)
        return [(tr, va)] if (tr and va) else []
    rng_split = np.random.default_rng(seed)
    perm = rng_split.permutation(len(unique_unordered))
    splits: list[tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]] = []
    for idx_arr in np.array_split(perm, folds):
        val_set = {unique_unordered[i] for i in idx_arr.tolist()}
        train_obs = {
            k: v for k, v in obs.items() if (min(k[0], k[1]), max(k[0], k[1])) not in val_set
        }
        val_obs = {k: v for k, v in obs.items() if (min(k[0], k[1]), max(k[0], k[1])) in val_set}
        if train_obs and val_obs:
            splits.append((train_obs, val_obs))
    return splits


def _build_training_list(
    obs: dict[tuple[int, int], float],
    relations_df: pd.DataFrame,
    id_to_idx: dict[int, int],
    *,
    is_synergy: bool,
) -> list[tuple[int, int, float, float]]:
    """Legacy helper retained for direct CV non-leakage unit test compatibility."""
    pairs: list[tuple[int, int, float, float]] = [
        (a, b, val, 1.0) for (a, b), val in obs.items()
    ]
    for (a, b), val in obs.items():
        if (b, a) not in obs:
            mirrored = val if is_synergy else -val * 0.85
            pairs.append((b, a, mirrored, 0.75))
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
    """Backward-compatible wrapper preserving strict train-only CV split semantics."""
    n_heroes = x_proj.shape[0]
    if n_heroes == 0:
        zeros = np.zeros((0, 0), dtype=np.float64)
        return zeros, zeros, {"observed_edges": 0.0, "val_rmse": 0.0, "baseline_rmse": 0.0}

    def _fit_on(subset: list[tuple[int, int, float, float]]) -> np.ndarray:
        idx_a = np.array([p[0] for p in subset], dtype=np.int64)
        idx_b = np.array([p[1] for p in subset], dtype=np.int64)
        y = np.array([p[2] for p in subset], dtype=np.float64)
        w = np.array([p[3] for p in subset], dtype=np.float64)
        z = _pair_design(x_proj, idx_a, idx_b)
        zw = z * w[:, None]
        reg = np.eye(z.shape[1], dtype=np.float64) * ridge_alpha
        reg[0, 0] = 1e-6
        return np.linalg.solve(zw.T @ z + reg, zw.T @ y)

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
        theta_cv = _fit_on(train_pairs)
        va = np.array([k[0] for k in val_obs], dtype=np.int64)
        vb = np.array([k[1] for k in val_obs], dtype=np.int64)
        vy = np.array(list(val_obs.values()), dtype=np.float64)
        preds_cv = np.clip(
            _pair_design(x_proj, va, vb) @ theta_cv, -MAX_MATCHUP_LIFT, MAX_MATCHUP_LIFT
        )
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
    theta_full = _fit_on(full_pairs)
    all_a = np.repeat(np.arange(n_heroes, dtype=np.int64), n_heroes)
    all_b = np.tile(np.arange(n_heroes, dtype=np.int64), n_heroes)
    kit_mat = (_pair_design(x_proj, all_a, all_b) @ theta_full).reshape(n_heroes, n_heroes)
    full_mat = np.clip(kit_mat, -MAX_MATCHUP_LIFT, MAX_MATCHUP_LIFT)
    np.fill_diagonal(full_mat, 0.0)
    if symmetric:
        full_mat = 0.5 * (full_mat + full_mat.T)
    return full_mat, kit_mat, metrics


def _collect_clean_edges(
    paths: ProjectPaths,
    id_to_idx: dict[int, int],
    config: MatchupTrainingConfig,
) -> tuple[
    dict[tuple[int, int], float],
    dict[tuple[int, int], float],
    dict[tuple[int, int], float],
]:
    """Collect balanced ``hero_matchups`` edges and separate ``subheroes`` supplement.

    Falls back to using ``subheroes`` as observed counters only when ``hero_matchups``
    has zero counter rows (e.g., minimal synthetic unit-test fixtures).
    """
    matchup_ranks = {r.strip().lower() for r in config.matchup_ranks if r.strip()}
    matchup_days = {int(d) for d in config.matchup_days}
    subhero_ranks = {r.strip().lower() for r in config.subhero_ranks if r.strip()}
    subhero_days = {int(d) for d in config.subhero_days}

    counter_acc: dict[tuple[int, int], list[float]] = {}
    synergy_acc: dict[tuple[int, int], list[float]] = {}
    subhero_acc: dict[tuple[int, int], list[float]] = {}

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
                if float(app_raw) < config.min_appearance_rate:
                    continue
            raw_lift = float(lift)
            if abs(raw_lift) > config.max_abs_lift:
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
            if abs(raw_lift) > config.max_abs_lift:
                continue
            a, b = int(hid), int(sid)
            if a in id_to_idx and b in id_to_idx and a != b:
                subhero_acc.setdefault((id_to_idx[a], id_to_idx[b]), []).append(raw_lift)

    counter_obs = {k: float(np.mean(v)) for k, v in counter_acc.items()}
    synergy_obs = {k: float(np.mean(v)) for k, v in synergy_acc.items()}
    subhero_supp = {k: float(np.mean(v)) for k, v in subhero_acc.items()}

    if not counter_obs and subhero_supp:
        # Synthetic/minimal fallback where hero_counter matchup files were not seeded.
        return subhero_supp, synergy_obs, {}
    return counter_obs, synergy_obs, subhero_supp


def _collect_observed_edges(
    paths: ProjectPaths,
    id_to_idx: dict[int, int],
    config: MatchupTrainingConfig | None = None,
) -> tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]:
    """Backward-compatible wrapper returning (counter_obs, synergy_obs)."""
    cfg = config or MatchupTrainingConfig()
    c_obs, s_obs, _ = _collect_clean_edges(paths, id_to_idx, cfg)
    return c_obs, s_obs


def _read_checkpoint_date(path: Path) -> str:
    if not path.exists():
        return ""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return ""
    return str(data.get("snapshot_date") or "").strip() if isinstance(data, dict) else ""


def _collect_data_freshness(
    paths: ProjectPaths,
    matchups_df: pd.DataFrame,
    rank_stats_df: pd.DataFrame,
    total_hero_count: int,
) -> dict[str, Any]:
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
            top = patches_df.sort_values("published_at_iso", ascending=False).iloc[0]
            latest_patch_title = str(top.get("title") or "").strip()
            latest_patch_iso = str(top.get("published_at_iso") or "").strip()

    patch_date = latest_patch_iso[:10] if len(latest_patch_iso) >= 10 else ""
    return {
        "matchups_snapshot_date": matchups_date,
        "rank_stats_snapshot_date": rank_stats_date,
        "latest_patch_title": latest_patch_title,
        "latest_patch_published_iso": latest_patch_iso,
        "matchups_hero_count": matchups_hero_count,
        "total_hero_count": int(total_hero_count),
        "is_stale_vs_patch": bool(matchups_date and patch_date and matchups_date < patch_date),
    }


def _train_and_evaluate_m4(
    feats,
    obs: dict[tuple[int, int], float],
    extra_sub_obs: dict[tuple[int, int], float] | None,
    rel_counter: dict[tuple[int, int], float],
    rel_synergy: dict[tuple[int, int], float],
    rel_flags: dict[tuple[int, int], tuple[int, int, int]],
    cfg: MatchupTrainingConfig,
    *,
    symmetric: bool,
) -> tuple[np.ndarray, dict[str, Any]]:
    t0 = time.perf_counter()
    n = len(feats.hero_ids)
    if n == 0 or not obs:
        return np.zeros((n, n), dtype=np.float64), {
            "observed_edges": float(len(obs)),
            "val_rmse": 0.0,
            "baseline_rmse": 0.0,
        }

    if symmetric:
        x_m2 = feats.rich_x_svd
        rel_map = rel_synergy
        ridge_alpha = cfg.synergy_ridge_alpha
        latent_rank = cfg.synergy_latent_rank
        latent_reg = cfg.synergy_latent_reg
        censor_lambda = cfg.synergy_censor_lambda
        blend_w = cfg.synergy_blend_weight
        sub_obs = None
    else:
        x_m2 = feats.lean_x
        rel_map = rel_counter
        ridge_alpha = cfg.counter_ridge_alpha
        latent_rank = cfg.counter_latent_rank
        latent_reg = cfg.counter_latent_reg
        censor_lambda = cfg.counter_censor_lambda
        blend_w = cfg.counter_blend_weight
        sub_obs = extra_sub_obs

    # 5-fold unordered-pair-grouped CV (strictly excluding val pairs from subheroes supplement).
    cv_splits = _kfold_observed_edges(obs, folds=cfg.cv_folds, seed=cfg.seed)
    va_list: list[np.ndarray] = []
    vb_list: list[np.ndarray] = []
    vy_list: list[np.ndarray] = []
    base_list: list[np.ndarray] = []
    m2_preds_list: list[np.ndarray] = []
    m3_preds_list: list[np.ndarray] = []
    s2_stds: list[float] = []

    for fi, (tr_obs, val_obs) in enumerate(cv_splits):
        val_unordered = {(min(a, b), max(a, b)) for a, b in val_obs}
        safe_sub = (
            {
                k: v
                for k, v in sub_obs.items()
                if (min(k[0], k[1]), max(k[0], k[1])) not in val_unordered
            }
            if sub_obs
            else None
        )
        m2_mat, s2_std = fit_hybrid_lbfgs_matrix(
            x_m2,
            n,
            tr_obs,
            rel_map,
            feats.pick_rates,
            symmetric=symmetric,
            extra_sub_obs=safe_sub,
            sub_weight=cfg.subhero_weight,
            ridge_alpha=ridge_alpha,
            latent_rank=latent_rank,
            latent_reg=latent_reg,
            censor_lambda=censor_lambda,
            max_abs_lift=cfg.max_abs_lift,
        )
        m3_mat = fit_predict_gbdt_matrix(
            feats,
            tr_obs,
            rel_flags,
            rel_counter,
            rel_synergy,
            symmetric=symmetric,
            n_estimators=cfg.gbdt_n_estimators,
            max_depth=cfg.gbdt_max_depth,
            learning_rate=cfg.gbdt_learning_rate,
            reg_lambda=cfg.gbdt_reg_lambda,
            min_child_weight=cfg.gbdt_min_child_weight,
            max_abs_lift=cfg.max_abs_lift,
            seed=cfg.seed + fi,
        )
        va_keys = sorted(val_obs.keys())
        va_arr = np.array([k[0] for k in va_keys], dtype=np.int64)
        vb_arr = np.array([k[1] for k in va_keys], dtype=np.int64)
        vy_arr = np.array([val_obs[k] for k in va_keys], dtype=np.float64)
        tr_mean = float(np.mean(list(tr_obs.values())))

        va_list.append(va_arr)
        vb_list.append(vb_arr)
        vy_list.append(vy_arr)
        base_list.append(np.full_like(vy_arr, tr_mean))
        m2_preds_list.append(m2_mat[va_arr, vb_arr])
        m3_preds_list.append(m3_mat[va_arr, vb_arr])
        s2_stds.append(s2_std)

    metrics: dict[str, Any] = {
        "observed_edges": float(len(obs)),
        "blend_weight": blend_w,
        "subhero_supplement_edges": float(len(sub_obs)) if sub_obs else 0.0,
    }
    if vy_list:
        va_cat = np.concatenate(va_list)
        vb_cat = np.concatenate(vb_list)
        vy_cat = np.concatenate(vy_list)
        base_cat = np.concatenate(base_list)
        m2_cat = np.concatenate(m2_preds_list)
        m3_cat = np.concatenate(m3_preds_list)
        blend_cat = np.clip(
            blend_w * m2_cat + (1.0 - blend_w) * m3_cat,
            -cfg.max_abs_lift,
            cfg.max_abs_lift,
        )
        metrics.update(_compute_regression_metrics(va_cat, vb_cat, vy_cat, blend_cat, base_cat))
        metrics["latent_stage_std"] = round(float(np.mean(s2_stds)), 5)
        metrics["component_metrics"] = {
            "m2_lbfgs_censor": _compute_regression_metrics(
                va_cat, vb_cat, vy_cat, m2_cat, base_cat
            ),
            "m3_gbdt": _compute_regression_metrics(va_cat, vb_cat, vy_cat, m3_cat, base_cat),
        }

    # Final full-data fit for production matrix export.
    full_m2, full_s2_std = fit_hybrid_lbfgs_matrix(
        x_m2,
        n,
        obs,
        rel_map,
        feats.pick_rates,
        symmetric=symmetric,
        extra_sub_obs=sub_obs,
        sub_weight=cfg.subhero_weight,
        ridge_alpha=ridge_alpha,
        latent_rank=latent_rank,
        latent_reg=latent_reg,
        censor_lambda=censor_lambda,
        max_abs_lift=cfg.max_abs_lift,
    )
    full_m3 = fit_predict_gbdt_matrix(
        feats,
        obs,
        rel_flags,
        rel_counter,
        rel_synergy,
        symmetric=symmetric,
        n_estimators=cfg.gbdt_n_estimators,
        max_depth=cfg.gbdt_max_depth,
        learning_rate=cfg.gbdt_learning_rate,
        reg_lambda=cfg.gbdt_reg_lambda,
        min_child_weight=cfg.gbdt_min_child_weight,
        max_abs_lift=cfg.max_abs_lift,
        seed=cfg.seed,
    )
    full_mat = np.clip(
        blend_w * full_m2 + (1.0 - blend_w) * full_m3,
        -cfg.max_abs_lift,
        cfg.max_abs_lift,
    )
    np.fill_diagonal(full_mat, 0.0)
    full_mat = 0.5 * (full_mat + full_mat.T) if symmetric else 0.5 * (full_mat - full_mat.T)

    sym_err = float(np.max(np.abs(full_mat - full_mat.T if symmetric else full_mat + full_mat.T)))
    assert sym_err < 1e-12, f"Matrix symmetry invariant violated: {sym_err}"
    metrics["symmetry_max_error"] = round(sym_err, 12)
    metrics["full_latent_stage_std"] = round(full_s2_std, 5)
    metrics["unobserved_stats"] = _unobserved_distribution(full_mat, obs, symmetric=symmetric)
    metrics["elapsed_seconds"] = round(time.perf_counter() - t0, 3)
    return full_mat, metrics


def build_matchup_matrices(
    paths: ProjectPaths,
    config: MatchupTrainingConfig | None = None,
) -> MatchupModelReport:
    """Train zero-dependency M4 Counter & Synergy blends and export matrices + metrics."""
    paths.ensure_base_dirs()
    cfg = config or MatchupTrainingConfig()
    heroes_df = _read_table(paths, "heroes")
    if heroes_df.empty:
        return MatchupModelReport()

    relations_df = _read_table(paths, "hero_relations")
    matchups_df = _read_table(paths, "hero_matchups")
    rank_stats_df = _read_table(paths, "hero_rank_stats")

    feats = build_rich_static_features(paths, heroes_df, rank_stats_df, svd_k=14)
    hero_ids = feats.hero_ids
    id_to_idx = feats.id_to_idx
    name_by_id = dict(
        zip(
            heroes_df["hero_id"].astype(int),
            heroes_df["name"].fillna("").astype(str),
            strict=True,
        )
    )

    counter_obs, synergy_obs, subhero_supp = _collect_clean_edges(paths, id_to_idx, cfg)
    rel_counter, rel_synergy, rel_flags = build_relation_priors(relations_df, id_to_idx)

    counter_pred, counter_metrics = _train_and_evaluate_m4(
        feats, counter_obs, subhero_supp, rel_counter, rel_synergy, rel_flags, cfg, symmetric=False
    )
    synergy_pred, synergy_metrics = _train_and_evaluate_m4(
        feats, synergy_obs, None, rel_counter, rel_synergy, rel_flags, cfg, symmetric=True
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
