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


@dataclass(slots=True)
class MatchupModelReport:
    """Training diagnostics and output file paths for 133x133 matchup models."""

    hero_count: int = 0
    counter_observed_edges: int = 0
    synergy_observed_edges: int = 0
    counter_metrics: dict[str, float] = field(default_factory=dict)
    synergy_metrics: dict[str, float] = field(default_factory=dict)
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
    train_obs, val_obs = _split_observed_edges(obs)
    train_pairs = _build_training_list(
        train_obs, relations_df, id_to_idx, is_synergy=symmetric
    )
    val_pairs = [(a, b, val, 1.0) for (a, b), val in val_obs.items()]

    metrics: dict[str, float] = {"observed_edges": float(len(obs))}
    if train_obs and train_pairs and val_pairs:
        theta_cv, u_cv, v_cv = _fit_on(train_pairs)
        va = np.array([p[0] for p in val_pairs], dtype=np.int64)
        vb = np.array([p[1] for p in val_pairs], dtype=np.int64)
        vy = np.array([p[2] for p in val_pairs], dtype=np.float64)
        preds_cv = _pair_design(x_proj, va, vb) @ theta_cv + np.sum(
            u_cv[va] * v_cv[vb], axis=1
        )
        preds_cv = np.clip(preds_cv, -MAX_MATCHUP_LIFT, MAX_MATCHUP_LIFT)
        train_mean = float(np.mean(list(train_obs.values())))
        metrics["val_rmse"] = round(float(np.sqrt(np.mean((preds_cv - vy) ** 2))), 6)
        metrics["val_mae"] = round(float(np.mean(np.abs(preds_cv - vy))), 6)
        metrics["baseline_rmse"] = round(float(np.sqrt(np.mean((vy - train_mean) ** 2))), 6)
        nonzero = np.abs(vy) > 1e-5
        if np.any(nonzero):
            metrics["sign_accuracy"] = round(
                float(np.mean(np.sign(preds_cv[nonzero]) == np.sign(vy[nonzero]))), 4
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
) -> tuple[dict[tuple[int, int], float], dict[tuple[int, int], float]]:
    """Aggregate observed counter (match_type=0) and synergy (match_type=1) edges."""
    counter_acc: dict[tuple[int, int], list[float]] = {}
    synergy_acc: dict[tuple[int, int], list[float]] = {}

    matchups_df = _read_table(paths, "hero_matchups")
    if not matchups_df.empty:
        for row in matchups_df.itertuples(index=False):
            hid = getattr(row, "hero_id", None)
            tid = getattr(row, "target_hero_id", None)
            lift = getattr(row, "increase_win_rate", None)
            rel = str(getattr(row, "relation_type", ""))
            if pd.isna(hid) or pd.isna(tid) or pd.isna(lift):
                continue
            a, b = int(hid), int(tid)
            if a not in id_to_idx or b not in id_to_idx or a == b:
                continue
            clipped_lift = float(np.clip(float(lift), -MAX_MATCHUP_LIFT, MAX_MATCHUP_LIFT))
            if "synergy" in rel:
                synergy_acc.setdefault((id_to_idx[a], id_to_idx[b]), []).append(clipped_lift)
            else:
                counter_acc.setdefault((id_to_idx[a], id_to_idx[b]), []).append(clipped_lift)

    sub_df = _read_table(paths, "hero_rank_subheroes")
    if not sub_df.empty:
        for row in sub_df.itertuples(index=False):
            hid = getattr(row, "hero_id", None)
            sid = getattr(row, "sub_hero_id", None)
            lift = getattr(row, "increase_win_rate", None)
            days_raw = getattr(row, "days_window", None)
            if pd.isna(hid) or pd.isna(sid) or pd.isna(lift):
                continue
            # Exclude noisy 1d/3d tiny-sample spikes and reject raw >15% anomalies
            # rather than clipping them down to a fake +0.15 ceiling.
            if days_raw is not None and not pd.isna(days_raw) and int(days_raw) < 7:
                continue
            raw_lift = float(lift)
            if abs(raw_lift) > MAX_MATCHUP_LIFT:
                continue
            a, b = int(hid), int(sid)
            if a in id_to_idx and b in id_to_idx and a != b:
                counter_acc.setdefault((id_to_idx[a], id_to_idx[b]), []).append(raw_lift)

    counter_obs = {k: float(np.mean(v)) for k, v in counter_acc.items()}
    synergy_obs = {k: float(np.mean(v)) for k, v in synergy_acc.items()}
    return counter_obs, synergy_obs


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


def build_matchup_matrices(paths: ProjectPaths) -> MatchupModelReport:
    """Train hybrid kit+latent models and export full 133x133 counter & synergy matrices."""
    paths.ensure_base_dirs()
    heroes_df = _read_table(paths, "heroes")
    if heroes_df.empty:
        return MatchupModelReport()

    relations_df = _read_table(paths, "hero_relations")
    hero_ids, x_proj = _build_kit_features(heroes_df)
    id_to_idx = {hid: idx for idx, hid in enumerate(hero_ids)}
    name_by_id = dict(
        zip(
            heroes_df["hero_id"].astype(int),
            heroes_df["name"].fillna("").astype(str),
            strict=True,
        )
    )

    counter_obs, synergy_obs = _collect_observed_edges(paths, id_to_idx)

    counter_pred, _, counter_metrics = _fit_hybrid_model(
        x_proj, counter_obs, relations_df, id_to_idx, symmetric=False
    )
    synergy_pred, _, synergy_metrics = _fit_hybrid_model(
        x_proj, synergy_obs, relations_df, id_to_idx, symmetric=True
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

    metrics_payload = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "hero_count": n,
        "total_directed_pairs": len(counter_df),
        "counter_model": counter_metrics,
        "synergy_model": synergy_metrics,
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
        output_files=output_files,
    )
